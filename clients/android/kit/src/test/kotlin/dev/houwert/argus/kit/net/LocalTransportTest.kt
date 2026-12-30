package dev.houwert.argus.kit.net

import dev.houwert.argus.kit.protocol.ProtocolJson
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.ServerSocketChannel
import java.nio.channels.SocketChannel
import java.nio.file.Files
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class LocalFrameReaderTest {
  @Test fun reassemblesFramesSplitAcrossChunks() {
    val a = encodeLocalFrame(LocalTransport.TAG_JSON, "hello".encodeToByteArray())
    val b = encodeLocalFrame(LocalTransport.TAG_MEDIA, byteArrayOf(1, 2, 3))
    val all = a + b
    val reader = LocalFrameReader()
    assertEquals(0, reader.feed(all.copyOfRange(0, 3)).size)
    val first = reader.feed(all.copyOfRange(3, a.size + 2))
    assertEquals(1, first.size)
    assertEquals("hello", first[0].copyOfRange(1, first[0].size).decodeToString())
    val second = reader.feed(all.copyOfRange(a.size + 2, all.size))
    assertContentEquals(byteArrayOf(LocalTransport.TAG_MEDIA, 1, 2, 3), second.single())
  }

  @Test fun rejectsOversizedFrames() {
    val header = ByteBuffer.allocate(4).putInt(LocalTransport.MAX_FRAME + 1).array()
    assertFailsWith<IllegalStateException> { LocalFrameReader().feed(header) }
  }
}

class LocalSocketsTest {
  @Test fun picksAPipeOnWindowsAndASocketFileElsewhere() {
    val pipe = LocalSockets.defaultPath("""C:\Users\me\.argus""", windows = true)
    assertTrue(pipe.startsWith("""\\.\pipe\argus-"""), pipe)
    assertTrue(pipe.endsWith("-host"))
    assertTrue(LocalSockets.isPipe(pipe))
    assertEquals(LocalSockets.homeHash("/a"), LocalSockets.homeHash("/a"))
    assertTrue(LocalSockets.homeHash("/a") != LocalSockets.homeHash("/b"))
    assertEquals(16, LocalSockets.homeHash("/a").length)
    assertEquals("/home/me/.argus/host.sock", LocalSockets.defaultPath("/home/me/.argus", windows = false))
  }

  /** Expected names from Node: `ipcPath(home, "host", "win32")`, which hashes `path.win32.resolve(home)`. */
  @Test fun matchesTheHostsPipeNameForTheSameHome() {
    fun pipe(home: String) = LocalSockets.defaultPath(home, windows = true)
    assertEquals("""\\.\pipe\argus-92312818723b82b4-host""", pipe("""C:\Users\me\.argus"""))
    assertEquals("""\\.\pipe\argus-92312818723b82b4-host""", pipe("""C:\Users\me\.argus\"""))
    assertEquals("""\\.\pipe\argus-92312818723b82b4-host""", pipe("C:/Users/me/.argus"))
    assertEquals("""\\.\pipe\argus-29ea231c6730f0f8-host""", pipe("c:/Users/me/./x/../.argus"))
    assertEquals("""\\.\pipe\argus-8a775ef3628949f4-host""", pipe("""\\srv\share\h\"""))
    assertEquals("""\\.\pipe\argus-28f709d79730058e-host""", pipe("""C:\"""))
    assertTrue(LocalSockets.isPipe("""\\?\pipe\x"""))
  }

  @Test fun longRequestsKeepTheirTimeouts() {
    assertEquals(30.seconds, LocalTransport.timeoutFor("list_projects"))
    assertEquals(16.minutes, LocalTransport.timeoutFor("boot_simulator"))
    assertEquals(11.minutes, LocalTransport.timeoutFor("blueprints.draft"))
    assertEquals(10.minutes, LocalTransport.timeoutFor("list_projects", 10.minutes))
    assertEquals(16.minutes, LocalTransport.timeoutFor("boot_simulator", 1.seconds))
  }
}

/** Against a fake host on a real Unix socket. */
class LocalTransportTest {
  private val dir = Files.createTempDirectory("lt")
  private val path = dir.resolve("h.sock").toString()
  private val server = ServerSocketChannel.open(StandardProtocolFamily.UNIX).apply { bind(UnixDomainSocketAddress.of(path)) }
  private val transport = LocalTransport(path, features = emptyList())

  @AfterTest fun tearDown() {
    transport.close()
    server.close()
    dir.toFile().deleteRecursively()
  }

  private fun SocketChannel.send(tag: Byte, body: ByteArray) {
    val buf = ByteBuffer.wrap(encodeLocalFrame(tag, body))
    while (buf.hasRemaining()) write(buf)
  }

  private fun SocketChannel.receive(reader: LocalFrameReader): ByteArray {
    val buf = ByteBuffer.allocate(4096)
    while (true) {
      buf.clear()
      if (read(buf) < 0) error("closed")
      buf.flip()
      val frames = reader.feed(ByteArray(buf.remaining()).also { buf.get(it) })
      if (frames.isNotEmpty()) return frames.first()
    }
  }

  @Test fun answersRequestsAndDeliversEventsAndMedia() = runBlocking {
    val host = thread {
      val conn = server.accept()
      val reader = LocalFrameReader()
      val frame = conn.receive(reader)
      val req = ProtocolJson.json.parseToJsonElement(frame.copyOfRange(1, frame.size).decodeToString()).jsonObject
      assertEquals("echo", req["method"]!!.jsonPrimitive.content)
      conn.send(LocalTransport.TAG_JSON, """{"type":"evt","seq":0,"event":"sessions.changed","payload":{}}""".encodeToByteArray())
      conn.send(LocalTransport.TAG_MEDIA, byteArrayOf(9, 8))
      conn.send(LocalTransport.TAG_JSON, """{"type":"res","seq":1,"id":"${req["id"]!!.jsonPrimitive.content}","ok":"hi"}""".encodeToByteArray())
      Thread.sleep(200)
      conn.close()
    }
    withTimeout(10.seconds) {
      val event = async { transport.events.filterIsInstance<Transport.Event.Message>().first() }
      val media = async { transport.events.filterIsInstance<Transport.Event.Media>().first() }
      transport.start()
      transport.state.first { it == Transport.State.Ready }
      assertEquals("hi", transport.request("echo", JsonObject(emptyMap()), String.serializer()))
      assertEquals("sessions.changed", event.await().envelope.event)
      assertContentEquals(byteArrayOf(9, 8), media.await().data)
    }
    host.join()
  }

  @Test fun failsPendingRequestsAndReconnectsWhenTheHostDrops() = runBlocking {
    val host = thread {
      server.accept().use { it.receive(LocalFrameReader()) }
      server.accept().use { Thread.sleep(500) }
    }
    withTimeout(10.seconds) {
      transport.start()
      transport.state.first { it == Transport.State.Ready }
      assertFailsWith<TransportException.NotReady> {
        transport.request("never", JsonObject(emptyMap()), String.serializer())
      }
      transport.state.first { it == Transport.State.Offline }
      transport.state.first { it == Transport.State.Ready }
    }
    host.join()
  }

  @Test fun aRequestGivesUpAtItsOwnTimeout() = runBlocking {
    val host = thread {
      server.accept().use { conn ->
        conn.receive(LocalFrameReader())
        Thread.sleep(1_500)
      }
    }
    withTimeout(10.seconds) {
      transport.start()
      transport.state.first { it == Transport.State.Ready }
      val start = System.nanoTime()
      assertFailsWith<TransportException.TimedOut> {
        transport.request("slow", JsonObject(emptyMap()), String.serializer(), timeout = 200.milliseconds)
      }
      assertTrue(System.nanoTime() - start < 1_000_000_000L)
    }
    host.join()
  }

  @Test fun gatewayErrorsSurfaceAsGatewayExceptions() = runBlocking {
    val host = thread {
      server.accept().use { conn ->
        val frame = conn.receive(LocalFrameReader())
        val id = ProtocolJson.json.parseToJsonElement(frame.copyOfRange(1, frame.size).decodeToString()).jsonObject["id"]!!.jsonPrimitive.content
        conn.send(LocalTransport.TAG_JSON, """{"type":"res","seq":0,"id":"$id","error":{"code":"bad_request","message":"no"}}""".encodeToByteArray())
        Thread.sleep(200)
      }
    }
    withTimeout(10.seconds) {
      transport.start()
      transport.state.first { it == Transport.State.Ready }
      val e = assertFailsWith<TransportException.Gateway> { transport.request("x", JsonObject(emptyMap()), String.serializer()) }
      assertEquals("bad_request", e.payload.code)
    }
    host.join()
  }
  @Test fun declaresItsFeaturesBeforeAnyRequest() = runBlocking {
    val declaring = LocalTransport(path)
    val seen = mutableListOf<JsonObject>()
    val host = thread {
      server.accept().use { conn ->
        val reader = LocalFrameReader()
        val buffer = ByteBuffer.allocate(4096)
        while (seen.size < 2) {
          buffer.clear()
          if (conn.read(buffer) < 0) break
          buffer.flip()
          for (frame in reader.feed(ByteArray(buffer.remaining()).also { buffer.get(it) })) {
            seen += ProtocolJson.json.parseToJsonElement(frame.copyOfRange(1, frame.size).decodeToString()).jsonObject
          }
        }
        conn.send(LocalTransport.TAG_JSON, """{"type":"res","seq":0,"id":"${seen[0]["id"]!!.jsonPrimitive.content}","ok":{}}""".encodeToByteArray())
        conn.send(LocalTransport.TAG_JSON, """{"type":"res","seq":1,"id":"${seen[1]["id"]!!.jsonPrimitive.content}","ok":"hi"}""".encodeToByteArray())
        Thread.sleep(200)
      }
    }
    try {
      withTimeout(10.seconds) {
        declaring.start()
        declaring.state.first { it == Transport.State.Ready }
        assertEquals("hi", declaring.request("echo", JsonObject(emptyMap()), String.serializer()))
      }
      host.join()
      assertEquals("connection.features", seen[0]["method"]!!.jsonPrimitive.content)
      assertEquals("[\"image_refs\"]", seen[0]["params"]!!.jsonObject["features"].toString())
      assertEquals("echo", seen[1]["method"]!!.jsonPrimitive.content)
    } finally {
      declaring.close()
    }
  }
}
