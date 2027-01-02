package dev.houwert.argus.core.images

import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.GatewayErrorPayload
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertSame
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest

/** Files an agent shows in its message by path, through `agents.local_image`. */
class AgentImageCacheTest {
  private class Call(val path: String, val offset: Long, val version: String?)

  /** A computer holding files by path, each with a version that changes when its bytes do. */
  private class FakeFiles : ChatImageFetcher {
    val files = HashMap<String, Pair<ByteArray, String>>()
    val calls = mutableListOf<Call>()
    var chunkSize = Int.MAX_VALUE
    var failWith: Exception? = null
    /** Runs before each answer, so a test can change a file between pieces. */
    var beforeAnswer: (Call) -> Unit = {}

    override suspend fun chunk(agentKey: String, sha256: String, offset: Long) = error("not a sha fetch")

    override suspend fun byId(agentKey: String, imageId: String) = error("not an id fetch")

    override suspend fun local(agentKey: String, path: String, offset: Long, version: String?): ChatImageFetcher.LocalChunk {
      val call = Call(path, offset, version)
      calls += call
      beforeAnswer(call)
      failWith?.let { throw it }
      val (bytes, current) = files[path] ?: throw refused("missing")
      if (offset > 0 && version != current) throw refused("changed")
      if (offset == 0L && version == current) return ChatImageFetcher.LocalChunk("", "image/png", bytes.size.toLong(), 0, current, unchanged = true)
      val end = minOf(bytes.size.toLong(), offset + chunkSize).toInt()
      val piece = bytes.copyOfRange(offset.toInt(), end)
      return ChatImageFetcher.LocalChunk(Base64.getEncoder().encodeToString(piece), "image/png", bytes.size.toLong(), offset, current)
    }

    fun refused(reason: String) = TransportException.Gateway(GatewayErrorPayload("not_found", reason))
  }

  private fun TestScope.cache(fetcher: FakeFiles) = ChatImageCache(this, fetcher, io = StandardTestDispatcher(testScheduler))

  private val ref = ChatImageRef.local("/work/slot-01/shots/login.png")

  @Test fun loadsInPieces() = runTest {
    val fetcher = FakeFiles().apply {
      files[ref.localPath!!] = ByteArray(10) { it.toByte() } to "v1"
      chunkSize = 4
    }
    val cache = cache(fetcher)
    cache.load("agent", ref)
    advanceUntilIdle()
    val loaded = assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
    assertContentEquals(ByteArray(10) { it.toByte() }, loaded.image.bytes)
    assertEquals("v1", loaded.image.version)
    assertEquals(listOf(0L, 4L, 8L), fetcher.calls.map { it.offset })
    // Past the first piece it sends the version it's reading, so a file changing mid-way is refused.
    assertEquals(listOf(null, "v1", "v1"), fetcher.calls.map { it.version })
  }

  @Test fun refusalIsUnavailableWithoutRetry() = runTest {
    val fetcher = FakeFiles()
    val cache = cache(fetcher)
    val failures = mutableListOf<ChatImageFailure>()
    cache.onFetchFailed = { failures += it }
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(ChatImageState.Unavailable, cache.state("agent", ref).value)
    // Shown again, it isn't asked for again: nothing changes until the file does.
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(1, fetcher.calls.size)
    // The computer counts its own refusals.
    assertEquals(emptyList(), failures)
  }

  @Test fun connectionFailureIsFailedAndReported() = runTest {
    val fetcher = FakeFiles().apply { failWith = TransportException.TimedOut() }
    val cache = cache(fetcher)
    val failures = mutableListOf<ChatImageFailure>()
    cache.onFetchFailed = { failures += it }
    cache.load("agent", ref)
    advanceUntilIdle()
    assertEquals(ChatImageState.Failed(ChatImageFailure.Reason.Timeout), cache.state("agent", ref).value)
    assertEquals(ChatImageFailure.Source.AgentMessage, failures.single().source)
    fetcher.failWith = null
    fetcher.files[ref.localPath!!] = byteArrayOf(1) to "v1"
    cache.retry("agent", ref)
    advanceUntilIdle()
    assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
  }

  @Test fun changedFileShowsAsItIsNow() = runTest {
    val fetcher = FakeFiles().apply { files[ref.localPath!!] = byteArrayOf(1, 1) to "v1" }
    val cache = cache(fetcher)
    cache.load("agent", ref)
    advanceUntilIdle()
    fetcher.files[ref.localPath!!] = byteArrayOf(2, 2, 2) to "v2"
    cache.revalidate("agent", ref)
    advanceUntilIdle()
    val loaded = assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
    assertContentEquals(byteArrayOf(2, 2, 2), loaded.image.bytes)
    assertEquals("v1", fetcher.calls.last().version)
    // Deleted since: it says so rather than showing what was there.
    fetcher.files.remove(ref.localPath!!)
    cache.revalidate("agent", ref)
    advanceUntilIdle()
    assertEquals(ChatImageState.Unavailable, cache.state("agent", ref).value)
  }

  @Test fun unchangedKeepsTheImageWithoutRefetching() = runTest {
    val fetcher = FakeFiles().apply { files[ref.localPath!!] = byteArrayOf(5, 6, 7) to "v1" }
    val cache = cache(fetcher)
    cache.load("agent", ref)
    advanceUntilIdle()
    val before = assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value).image
    cache.revalidate("agent", ref)
    advanceUntilIdle()
    assertSame(before, assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value).image)
    assertEquals(2, fetcher.calls.size)
    assertEquals("v1", fetcher.calls[1].version)
    // Not reachable right now: it keeps showing the image it has.
    fetcher.failWith = TransportException.TimedOut()
    cache.revalidate("agent", ref)
    advanceUntilIdle()
    assertSame(before, assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value).image)
  }

  @Test fun fileChangingMidTransferStartsOver() = runTest {
    val fetcher = FakeFiles().apply {
      files[ref.localPath!!] = ByteArray(8) { 1 } to "v1"
      chunkSize = 4
    }
    fetcher.beforeAnswer = { call -> if (call.offset == 4L && call.version == "v1") fetcher.files[ref.localPath!!] = ByteArray(6) { 2 } to "v2" }
    val cache = cache(fetcher)
    cache.load("agent", ref)
    advanceUntilIdle()
    val loaded = assertIs<ChatImageState.Loaded>(cache.state("agent", ref).value)
    assertContentEquals(ByteArray(6) { 2 }, loaded.image.bytes)
  }

  @Test fun pathsAreKeptPerAgentAndPagedById() = runTest {
    val fetcher = FakeFiles().apply { files[ref.localPath!!] = byteArrayOf(1) to "v1" }
    val cache = cache(fetcher)
    // The viewer pages by id: an unregistered local id still resolves to its path.
    assertEquals(ref, cache.ref("agent", ref.imageId))
    cache.load("agent-a", ref)
    cache.load("agent-b", ref)
    advanceUntilIdle()
    assertEquals(2, fetcher.calls.size)
  }
}
