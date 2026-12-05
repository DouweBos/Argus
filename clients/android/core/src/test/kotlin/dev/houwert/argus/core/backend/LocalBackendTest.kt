package dev.houwert.argus.core.backend

import dev.houwert.argus.kit.net.LocalFrameReader
import dev.houwert.argus.kit.net.LocalTransport
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.net.encodeLocalFrame
import dev.houwert.argus.kit.protocol.EmptyParams
import dev.houwert.argus.kit.protocol.EventEnvelope
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.Commands
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.ServerSocketChannel
import java.nio.channels.SocketChannel
import java.nio.file.Files
import kotlin.concurrent.thread
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

class LocalBackendTest {
  private fun SocketChannel.send(json: String) {
    val buf = ByteBuffer.wrap(encodeLocalFrame(LocalTransport.TAG_JSON, json.encodeToByteArray()))
    while (buf.hasRemaining()) write(buf)
  }

  private fun SocketChannel.receiveId(): String {
    val reader = LocalFrameReader()
    val buf = ByteBuffer.allocate(4096)
    while (true) {
      buf.clear()
      read(buf)
      buf.flip()
      val frame = reader.feed(ByteArray(buf.remaining()).also { buf.get(it) }).firstOrNull() ?: continue
      return ProtocolJson.json.parseToJsonElement(frame.copyOfRange(1, frame.size).decodeToString()).jsonObject["id"]!!.jsonPrimitive.content
    }
  }

  @Test fun routesPlatformRequestsToTheAppAndEverythingElseToTheStores() = runBlocking {
    val dir = Files.createTempDirectory("lb")
    val path = dir.resolve("h.sock").toString()
    val server = ServerSocketChannel.open(StandardProtocolFamily.UNIX).apply { bind(UnixDomainSocketAddress.of(path)) }
    val platform = CompletableDeferred<EventEnvelope>()
    val backend = LocalBackend(path) { platform.complete(it) }
    val host = thread {
      server.accept().use { conn ->
        val id = conn.receiveId()
        conn.send("""{"type":"evt","seq":0,"event":"platform.request","payload":{"kind":"focus_ui"}}""")
        conn.send("""{"type":"evt","seq":1,"event":"sessions.changed","payload":{}}""")
        conn.send("""{"type":"res","seq":2,"id":"$id","ok":"1.2.3"}""")
        Thread.sleep(300)
      }
    }
    try {
      withTimeout(10.seconds) {
        assertEquals(HostBackendKind.Local, backend.kind)
        val events = async { backend.events().filterIsInstance<HostEvent.Event>().first() }
        backend.transport.state.first { it == Transport.State.Ready }
        assertEquals("1.2.3", backend.request(Commands.GetAppVersion, EmptyParams()))
        assertEquals("sessions.changed", events.await().envelope.event)
        assertEquals("platform.request", platform.await().event)
      }
    } finally {
      host.join()
      backend.disconnect()
      server.close()
      dir.toFile().deleteRecursively()
    }
  }
}
