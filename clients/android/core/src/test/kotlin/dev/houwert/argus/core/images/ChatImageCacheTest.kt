package dev.houwert.argus.core.images

import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.GatewayErrorPayload
import java.nio.file.Files
import java.util.Base64
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest

class ChatImageCacheTest {
  private val dir = Files.createTempDirectory("chat-images").toFile()

  @AfterTest fun tearDown() {
    dir.deleteRecursively()
  }

  private class FakeFetcher : ChatImageFetcher {
    val blobs = HashMap<String, ByteArray>()
    val byIdImages = HashMap<String, ByteArray>()
    val chunkCalls = mutableListOf<Pair<String, Long>>()
    val idCalls = mutableListOf<String>()
    var chunkSize = Int.MAX_VALUE
    var failWith: Exception? = null
    var gate: CompletableDeferred<Unit>? = null

    override suspend fun chunk(agentKey: String, sha256: String, offset: Long): ChatImageFetcher.Chunk {
      chunkCalls += sha256 to offset
      gate?.await()
      failWith?.let { throw it }
      val blob = blobs[sha256] ?: throw TransportException.Gateway(GatewayErrorPayload("not_found", "no"))
      val end = minOf(blob.size.toLong(), offset + chunkSize).toInt()
      val piece = blob.copyOfRange(offset.toInt(), end)
      return ChatImageFetcher.Chunk(Base64.getEncoder().encodeToString(piece), "image/png", blob.size.toLong())
    }

    override suspend fun byId(agentKey: String, imageId: String): ChatImageFetcher.Encoded {
      idCalls += "$agentKey/$imageId"
      failWith?.let { throw it }
      val bytes = byIdImages[imageId] ?: throw TransportException.Gateway(GatewayErrorPayload("not_found", "no"))
      return ChatImageFetcher.Encoded(Base64.getEncoder().encodeToString(bytes), "image/jpeg")
    }
  }

  private fun sha(n: Int) = n.toString(16).padStart(64, '0')

  private fun TestScope.cache(fetcher: FakeFetcher, memory: Long = ChatImageCache.MEMORY_LIMIT, disk: Long = ChatImageCache.DISK_LIMIT): ChatImageCache {
    val dispatcher = StandardTestDispatcher(testScheduler)
    return ChatImageCache(this, fetcher, memory, disk, io = dispatcher).also { it.useDisk(dir) }
  }

  @Test fun sameShaIsFetchedOnce() = runTest {
    val fetcher = FakeFetcher().apply { blobs[sha(1)] = byteArrayOf(1, 2, 3) }
    val cache = cache(fetcher)
    val ref = ChatImageRef("img-a", "image/png", sha(1), 3)
    // The same screenshot in two chats, asked for at once.
    cache.load("agent-1", ref)
    cache.load("agent-2", ref.copy(imageId = "img-b"))
    advanceUntilIdle()
    assertEquals(1, fetcher.chunkCalls.size)
    val loaded = assertIs<ChatImageState.Loaded>(cache.state("agent-2", ref.copy(imageId = "img-b")).value)
    assertContentEquals(byteArrayOf(1, 2, 3), loaded.image.bytes)

    // A fresh cache (next launch) reads it from disk instead of the computer.
    val next = cache(fetcher)
    next.load("agent-3", ref)
    advanceUntilIdle()
    assertEquals(1, fetcher.chunkCalls.size)
    assertIs<ChatImageState.Loaded>(next.state("agent-3", ref).value)
  }

  @Test fun evictsLeastRecentlyUsed() = runTest {
    val fetcher = FakeFetcher()
    for (n in 1..3) fetcher.blobs[sha(n)] = ByteArray(40) { n.toByte() }
    // Room for two in memory and two on disk.
    val cache = cache(fetcher, memory = 100, disk = 100)
    val refs = (1..3).map { ChatImageRef("img-$it", "image/png", sha(it), 40) }
    cache.load("a", refs[0])
    advanceUntilIdle()
    cache.load("a", refs[1])
    advanceUntilIdle()
    // Touch the first so the second is the least recently used.
    assertTrue(cache.cached("a", refs[0]) != null)
    cache.load("a", refs[2])
    advanceUntilIdle()
    assertNull(cache.cached("a", refs[1]))
    assertTrue(cache.cached("a", refs[0]) != null)
    assertEquals(ChatImageState.Idle, cache.state("a", refs[1]).value)
    // Gone from memory but still on disk until the disk limit.
    assertTrue(dir.resolve(sha(2)).isFile)
    assertTrue(dir.resolve(sha(3)).isFile)
    assertTrue(!dir.resolve(sha(1)).isFile)
    cache.load("a", refs[1])
    advanceUntilIdle()
    assertEquals(3, fetcher.chunkCalls.size)
    assertIs<ChatImageState.Loaded>(cache.state("a", refs[1]).value)
  }

  @Test fun fallsBackToImageId() = runTest {
    val fetcher = FakeFetcher().apply { byIdImages["img-1"] = byteArrayOf(9, 9) }
    val cache = cache(fetcher)
    // An older computer sends no sha256; a malformed one is treated the same.
    for (ref in listOf(ChatImageRef("img-1", "image/jpeg"), ChatImageRef("img-1", sha256 = "../../etc/passwd"))) {
      cache.load("agent", ref)
      advanceUntilIdle()
      val loaded = assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
      assertEquals("image/jpeg", loaded.image.mediaType)
    }
    assertEquals(listOf("agent/img-1"), fetcher.idCalls)
    assertTrue(fetcher.chunkCalls.isEmpty())
    // Kept in memory only.
    assertTrue(dir.listFiles().orEmpty().isEmpty())
  }

  @Test fun reassemblesChunks() = runTest {
    val blob = ByteArray(10) { it.toByte() }
    val fetcher = FakeFetcher().apply {
      blobs[sha(7)] = blob
      chunkSize = 4
    }
    val cache = cache(fetcher)
    val ref = ChatImageRef("img", "image/png", sha(7), 10)
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(listOf(0L, 4L, 8L), fetcher.chunkCalls.map { it.second })
    assertContentEquals(blob, assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value).image.bytes)
  }

  @Test fun failureThenRetry() = runTest {
    val fetcher = FakeFetcher().apply {
      blobs[sha(5)] = byteArrayOf(5)
      failWith = TransportException.TimedOut()
    }
    val cache = cache(fetcher)
    val failures = mutableListOf<ChatImageFailure>()
    cache.onFetchFailed = { failures += it }
    val ref = ChatImageRef("img", "image/png", sha(5), 1)
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(ChatImageState.Failed(ChatImageFailure.Reason.Timeout), cache.state("agent", ref).value)
    assertEquals(listOf(ChatImageFailure(ChatImageFailure.Reason.Timeout, retry = false, "under_1mb")), failures)

    // A plain load doesn't spin on a failure; Retry does.
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(1, fetcher.chunkCalls.size)
    fetcher.failWith = null
    fetcher.gate = CompletableDeferred()
    cache.retry("agent", ref)
    assertEquals(ChatImageState.Loading, cache.state("agent", ref).value)
    fetcher.gate!!.complete(Unit)
    advanceUntilIdle()
    assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
  }

  @Test fun theComputersOwnRefusalsAreNotReportedAgain() = runTest {
    val fetcher = FakeFetcher()
    val cache = cache(fetcher)
    val failures = mutableListOf<ChatImageFailure>()
    cache.onFetchFailed = { failures += it }
    val ref = ChatImageRef("img", "image/png", sha(8))
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(ChatImageState.Failed(null), cache.state("agent", ref).value)
    assertTrue(failures.isEmpty())
  }

  @Test fun badBytesFailAsDecode() = runTest {
    val fetcher = object : ChatImageFetcher {
      override suspend fun chunk(agentKey: String, sha256: String, offset: Long) = ChatImageFetcher.Chunk("not base64!", "image/png", 4)
      override suspend fun byId(agentKey: String, imageId: String) = error("unused")
    }
    val cache = ChatImageCache(this, fetcher, io = StandardTestDispatcher(testScheduler))
    val failures = mutableListOf<ChatImageFailure>()
    cache.onFetchFailed = { failures += it }
    val ref = ChatImageRef("img", "image/png", sha(9), 6_000_000)
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(ChatImageState.Failed(ChatImageFailure.Reason.Decode), cache.state("agent", ref).value)
    assertEquals(listOf(ChatImageFailure(ChatImageFailure.Reason.Decode, retry = false, "over_5mb")), failures)
  }

  @Test fun seededAttachmentsAreNeverFetched() = runTest {
    val fetcher = FakeFetcher()
    val cache = cache(fetcher)
    cache.seed("agent", "queued:1:img:0", ChatImage(byteArrayOf(4), "image/png"))
    val ref = ChatImageRef("queued:1:img:0")
    cache.load("agent", ref)
    advanceUntilIdle()
    assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
    assertTrue(fetcher.idCalls.isEmpty())
  }

  @Test fun validatesSha256() {
    assertTrue(ChatImageCache.isValidSha256("a".repeat(64)))
    assertTrue(!ChatImageCache.isValidSha256("A".repeat(64)))
    assertTrue(!ChatImageCache.isValidSha256("a".repeat(63)))
    assertTrue(!ChatImageCache.isValidSha256("../" + "a".repeat(61)))
  }
}
