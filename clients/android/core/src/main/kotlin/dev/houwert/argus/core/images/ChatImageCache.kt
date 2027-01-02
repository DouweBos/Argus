package dev.houwert.argus.core.images

import dev.houwert.argus.kit.net.TransportException
import java.io.ByteArrayOutputStream
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException

/**
 * Transcript images, fetched when a view asks and kept by sha256: a bounded memory LRU over a
 * bounded disk LRU (once [useDisk] names a folder), so the same screenshot in two chats is fetched once.
 * Images without a sha256 (older hosts) are fetched by id and kept in memory only, as are files an
 * agent shows by path, which [revalidate] checks against the file as it is now. Thread-safe.
 */
class ChatImageCache(
  private val scope: CoroutineScope,
  private val fetcher: ChatImageFetcher,
  private val memoryLimit: Long = MEMORY_LIMIT,
  private val diskLimit: Long = DISK_LIMIT,
  private val io: CoroutineDispatcher = Dispatchers.IO,
) {
  /** A fetch failed where the computer couldn't see it; the app counts it. */
  @Volatile var onFetchFailed: (ChatImageFailure) -> Unit = {}

  private val lock = Any()
  private val memory = LinkedHashMap<String, ChatImage>(16, 0.75f, true)
  private var memoryBytes = 0L
  private val states = HashMap<String, MutableStateFlow<ChatImageState>>()
  private val inFlight = HashMap<String, Job>()
  /** Attachments this device holds the bytes of; never fetched, never evicted. */
  private val seeded = HashMap<String, ChatImage>()
  /** What each transcript image id refers to, so the viewer can page by id. */
  private val refs = HashMap<String, ChatImageRef>()
  @Volatile private var disk: DiskStore? = null

  fun useDisk(dir: File) {
    disk = DiskStore(dir, diskLimit)
  }

  /** The cache key: the agent and path of a local file, the sha256, or the agent and id for an image without one. */
  fun key(agentKey: String, ref: ChatImageRef): String =
    ref.localPath?.let { localKey(agentKey, it) } ?: ref.validSha256 ?: idKey(agentKey, ref.imageId)

  fun state(agentKey: String, ref: ChatImageRef): StateFlow<ChatImageState> = synchronized(lock) {
    flowFor(agentKey, ref).asStateFlow()
  }

  /** The bytes if they're in memory now. */
  fun cached(agentKey: String, ref: ChatImageRef): ChatImage? = synchronized(lock) {
    seeded[idKey(agentKey, ref.imageId)] ?: memory[key(agentKey, ref)]
  }

  /** Fetch unless it's held, already coming, or failed; a failed one waits for [retry]. */
  fun load(agentKey: String, ref: ChatImageRef) = start(agentKey, ref, retry = false)

  fun retry(agentKey: String, ref: ChatImageRef) = start(agentKey, ref, retry = true)

  /**
   * A local file shown again: ask the computer whether it changed since, keeping the image meanwhile.
   * Unchanged keeps it, new bytes replace it, a refusal (the file is gone) makes it [ChatImageState.Unavailable].
   */
  fun revalidate(agentKey: String, ref: ChatImageRef) {
    if (ref.localPath == null) return
    val key = key(agentKey, ref)
    val job = synchronized(lock) {
      val held = (flowFor(agentKey, ref).value as? ChatImageState.Loaded)?.image ?: return
      if (key in inFlight) return
      scope.launch(start = CoroutineStart.LAZY) { fetch(agentKey, ref, key, retry = false, held) }.also { inFlight[key] = it }
    }
    job.start()
  }

  /** The bytes came but don't decode as an image: forget them and show the failure. */
  fun markUndecodable(agentKey: String, ref: ChatImageRef) {
    val key = key(agentKey, ref)
    synchronized(lock) {
      memory.remove(key)?.let { memoryBytes -= it.bytes.size }
      states[key]?.value = ChatImageState.Failed(ChatImageFailure.Reason.Decode)
    }
    ref.validSha256?.let { sha -> scope.launch(io) { disk?.remove(sha) } }
    onFetchFailed(ChatImageFailure(ChatImageFailure.Reason.Decode, retry = false, ChatImageFailure.sizeBucket(ref.bytes), source(ref)))
  }

  fun register(agentKey: String, images: List<ChatImageRef>) = synchronized(lock) {
    for (ref in images) refs[idKey(agentKey, ref.imageId)] = ref
  }

  /** The ref a transcript image id was [register]ed with, or one that fetches by id. */
  fun ref(agentKey: String, imageId: String): ChatImageRef = synchronized(lock) { refs[idKey(agentKey, imageId)] } ?: ChatImageRef.forId(imageId)

  /** An attachment this device already has, shown before any round trip. */
  fun seed(agentKey: String, imageId: String, image: ChatImage) = synchronized(lock) {
    val key = idKey(agentKey, imageId)
    seeded[key] = image
    states[key]?.value = ChatImageState.Loaded(image)
  }

  /** Another computer: drop what's held in memory. The disk stays, sha256s mean the same bytes anywhere. */
  fun clear() = synchronized(lock) {
    inFlight.values.forEach { it.cancel() }
    inFlight.clear()
    memory.clear()
    memoryBytes = 0
    seeded.clear()
    refs.clear()
    // Kept, not dropped: a view still on screen collects its flow and asks again from Idle.
    states.values.forEach { it.value = ChatImageState.Idle }
  }

  private fun flowFor(agentKey: String, ref: ChatImageRef): MutableStateFlow<ChatImageState> {
    val key = key(agentKey, ref)
    val held = seeded[idKey(agentKey, ref.imageId)] ?: memory[key]
    val flow = states.getOrPut(key) { MutableStateFlow(ChatImageState.Idle) }
    if (held != null && flow.value !is ChatImageState.Loaded) flow.value = ChatImageState.Loaded(held)
    return flow
  }

  private fun start(agentKey: String, ref: ChatImageRef, retry: Boolean) {
    val key = key(agentKey, ref)
    val job = synchronized(lock) {
      val flow = flowFor(agentKey, ref)
      if (flow.value is ChatImageState.Loaded || key in inFlight) return
      if ((flow.value is ChatImageState.Failed || flow.value is ChatImageState.Unavailable) && !retry) return
      flow.value = ChatImageState.Loading
      scope.launch(start = CoroutineStart.LAZY) { fetch(agentKey, ref, key, retry) }.also { inFlight[key] = it }
    }
    job.start()
  }

  /** With [held], a revalidation: failing to reach the computer keeps showing it. */
  private suspend fun fetch(agentKey: String, ref: ChatImageRef, key: String, retry: Boolean, held: ChatImage? = null) {
    val result = try {
      Result.success(withContext(io) { ref.localPath?.let { fetchLocalImage(fetcher, agentKey, it, held) } ?: resolve(agentKey, ref) })
    } catch (e: CancellationException) {
      synchronized(lock) {
        inFlight.remove(key)
        states[key]?.let { if (it.value is ChatImageState.Loading) it.value = ChatImageState.Idle }
      }
      throw e
    } catch (e: Exception) {
      Result.failure(e)
    }
    val reason = synchronized(lock) {
      inFlight.remove(key)
      val flow = states.getOrPut(key) { MutableStateFlow(ChatImageState.Idle) }
      result.fold(
        onSuccess = { image ->
          if (image !== held) {
            remember(key, image)
            flow.value = ChatImageState.Loaded(image)
          }
          null
        },
        onFailure = { error ->
          when {
            ref.localPath != null && (error is TransportException.Gateway || error is TransportException.Unsupported) -> {
              memory.remove(key)?.let { memoryBytes -= it.bytes.size }
              flow.value = ChatImageState.Unavailable
              null
            }
            held != null -> null
            else -> classify(error).also { flow.value = ChatImageState.Failed(it) }
          }
        },
      )
    }
    reason?.let { onFetchFailed(ChatImageFailure(it, retry, ChatImageFailure.sizeBucket(ref.bytes), source(ref))) }
  }

  private suspend fun resolve(agentKey: String, ref: ChatImageRef): ChatImage {
    val sha = ref.validSha256
    if (sha == null) {
      val encoded = fetcher.byId(agentKey, ref.imageId)
      return ChatImage(decode(encoded.data), encoded.mediaType)
    }
    disk?.read(sha)?.let { return ChatImage(it, ref.mediaType ?: ChatImage.sniff(it)) }
    val out = ByteArrayOutputStream((ref.bytes ?: 0L).coerceIn(0L, MAX_IMAGE_BYTES).toInt())
    var mediaType = ref.mediaType
    var total: Long
    do {
      val chunk = fetcher.chunk(agentKey, sha, out.size().toLong())
      total = chunk.totalBytes
      if (total > MAX_IMAGE_BYTES) throw ChatImageUndecodable("image too large")
      val piece = decode(chunk.data)
      if (piece.isEmpty() && out.size() < total) throw ChatImageUndecodable("empty piece")
      out.write(piece)
      mediaType = chunk.mediaType
    } while (out.size() < total)
    val bytes = out.toByteArray()
    if (bytes.isEmpty()) throw ChatImageUndecodable("empty image")
    disk?.write(sha, bytes)
    return ChatImage(bytes, mediaType ?: ChatImage.sniff(bytes))
  }

  /** Into memory, evicting the least recently used past the limit; a lone oversized image stays. */
  private fun remember(key: String, image: ChatImage) {
    memory.put(key, image)?.let { memoryBytes -= it.bytes.size }
    memoryBytes += image.bytes.size
    val iterator = memory.entries.iterator()
    while (memoryBytes > memoryLimit && memory.size > 1) {
      val eldest = iterator.next()
      if (eldest.key == key) break
      iterator.remove()
      memoryBytes -= eldest.value.bytes.size
      states[eldest.key]?.value = ChatImageState.Idle
    }
  }

  private fun classify(error: Throwable): ChatImageFailure.Reason? = when (error) {
    is ChatImageUndecodable, is SerializationException, is IllegalArgumentException -> ChatImageFailure.Reason.Decode
    is TransportException.TimedOut -> ChatImageFailure.Reason.Timeout
    // The host counted its own refusals.
    is TransportException.Gateway, is TransportException.Unsupported -> null
    else -> ChatImageFailure.Reason.Connection
  }

  private fun decode(base64: String): ByteArray = decodeBase64(base64)

  private fun source(ref: ChatImageRef) =
    if (ref.localPath != null) ChatImageFailure.Source.AgentMessage else ChatImageFailure.Source.Chat

  companion object {
    const val MEMORY_LIMIT = 64L * 1024 * 1024
    const val DISK_LIMIT = 256L * 1024 * 1024
    /** Past this the reply is wrong, not a screenshot. */
    const val MAX_IMAGE_BYTES = 64L * 1024 * 1024
    private const val ID_PREFIX = "id:"
    private val SHA256 = Regex("^[0-9a-f]{64}$")

    fun isValidSha256(value: String) = SHA256.matches(value)

    private fun idKey(agentKey: String, imageId: String) = "$ID_PREFIX$agentKey\u0000$imageId"

    private fun localKey(agentKey: String, path: String) = "local:$agentKey\u0000$path"
  }
}

/** Blobs named by their sha256 in one folder, least recently used deleted past [limit]. */
internal class DiskStore(private val dir: File, private val limit: Long) {
  private val index = LinkedHashMap<String, Long>(16, 0.75f, true)
  private var total = 0L
  private var loaded = false

  @Synchronized fun read(sha: String): ByteArray? {
    if (!ChatImageCache.isValidSha256(sha)) return null
    load()
    val file = File(dir, sha)
    if (index[sha] == null) return null
    val bytes = runCatching { file.readBytes() }.getOrNull()
    if (bytes == null || bytes.isEmpty()) {
      forget(sha)
      return null
    }
    file.setLastModified(System.currentTimeMillis())
    return bytes
  }

  @Synchronized fun write(sha: String, bytes: ByteArray) {
    if (!ChatImageCache.isValidSha256(sha)) return
    load()
    runCatching {
      dir.mkdirs()
      val temp = File(dir, "$sha.tmp")
      temp.writeBytes(bytes)
      val target = File(dir, sha)
      if (!temp.renameTo(target)) {
        target.delete()
        check(temp.renameTo(target))
      }
    }.onFailure { return }
    index.put(sha, bytes.size.toLong())?.let { total -= it }
    total += bytes.size
    trim()
  }

  @Synchronized fun remove(sha: String) {
    if (!ChatImageCache.isValidSha256(sha)) return
    load()
    forget(sha)
  }

  @Synchronized fun totalBytes(): Long {
    load()
    return total
  }

  private fun forget(sha: String) {
    index.remove(sha)?.let { total -= it }
    File(dir, sha).delete()
  }

  private fun trim() {
    val iterator = index.entries.iterator()
    while (total > limit && index.size > 1 && iterator.hasNext()) {
      val (sha, size) = iterator.next()
      iterator.remove()
      total -= size
      File(dir, sha).delete()
    }
  }

  private fun load() {
    if (loaded) return
    loaded = true
    val files = dir.listFiles().orEmpty()
    files.filter { it.name.endsWith(".tmp") }.forEach { it.delete() }
    files.filter { it.isFile && ChatImageCache.isValidSha256(it.name) }
      .sortedBy { it.lastModified() }
      .forEach {
        index[it.name] = it.length()
        total += it.length()
      }
  }
}
