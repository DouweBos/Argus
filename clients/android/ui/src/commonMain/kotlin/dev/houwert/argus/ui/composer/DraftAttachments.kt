package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.drafts.DraftSyncCache
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.Preferences
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

/**
 * A draft's images per agent, so a switch away or a relaunch keeps them. With a `directory` they
 * live in a file per agent; without one, in memory for the life of the process.
 */
class DraftAttachments(private val directory: File? = null) {
  private val memory = ConcurrentHashMap<String, List<RemoteImageAttachment>>()
  private val memoryEdits = ConcurrentHashMap<String, List<ImageEdits>>()
  private val serializer = ListSerializer(RemoteImageAttachment.serializer())
  private val editsSerializer = ListSerializer(ImageEdits.serializer())
  private val memorySync = ConcurrentHashMap<String, DraftSyncCache>()
  private val json = Json { ignoreUnknownKeys = true }

  fun load(agentId: String): List<RemoteImageAttachment> {
    val dir = directory ?: return memory[agentId].orEmpty()
    val file = file(dir, agentId)
    if (!file.exists()) return emptyList()
    return runCatching { Json.decodeFromString(serializer, file.readText()) }.getOrDefault(emptyList())
  }

  /** Each image's edits, in the attachments' order; a draft saved before edits existed has none. */
  fun loadEdits(agentId: String): List<ImageEdits> {
    val dir = directory ?: return memoryEdits[agentId].orEmpty()
    val file = file(dir, agentId, EDITS)
    if (!file.exists()) return emptyList()
    return runCatching { Json.decodeFromString(editsSerializer, file.readText()) }.getOrDefault(emptyList())
  }

  /** No attachments removes the agent's entry. */
  fun save(attachments: List<RemoteImageAttachment>, agentId: String, edits: List<ImageEdits> = emptyList()) {
    if (attachments.isEmpty()) return remove(agentId)
    val edited = edits.takeIf { list -> list.any { !it.isEmpty } }
    val dir = directory ?: run {
      memory[agentId] = attachments
      if (edited != null) memoryEdits[agentId] = edited else memoryEdits.remove(agentId)
      return
    }
    runCatching {
      dir.mkdirs()
      write(file(dir, agentId), Json.encodeToString(serializer, attachments))
      if (edited != null) write(file(dir, agentId, EDITS), Json.encodeToString(editsSerializer, edited))
      else file(dir, agentId, EDITS).delete()
    }
  }

  fun loadSync(agentId: String): DraftSyncCache {
    val dir = directory ?: return memorySync[agentId] ?: DraftSyncCache()
    val file = file(dir, agentId, SYNC)
    if (!file.exists()) return DraftSyncCache()
    return runCatching { json.decodeFromString(DraftSyncCache.serializer(), file.readText()) }.getOrDefault(DraftSyncCache())
  }

  /** An empty cache removes the agent's entry. */
  fun saveSync(cache: DraftSyncCache, agentId: String) {
    val empty = cache == DraftSyncCache()
    val dir = directory ?: run { if (empty) memorySync.remove(agentId) else memorySync[agentId] = cache; return }
    runCatching {
      if (empty) return@runCatching file(dir, agentId, SYNC).delete()
      dir.mkdirs()
      write(file(dir, agentId, SYNC), json.encodeToString(DraftSyncCache.serializer(), cache))
    }
  }

  fun remove(agentId: String) {
    val dir = directory ?: run { memory.remove(agentId); memoryEdits.remove(agentId); return }
    file(dir, agentId).delete()
    file(dir, agentId, EDITS).delete()
  }

  private fun write(target: File, text: String) {
    val temp = File(target.parentFile, target.name + ".tmp")
    temp.writeText(text)
    temp.renameTo(target)
  }

  /** Agent ids can carry slashes; the file name mustn't. */
  private fun file(dir: File, agentId: String, suffix: String = "") =
    File(dir, agentId.encodeToByteArray().joinToString("") { "%02x".format(it) } + suffix + ".json")

  private companion object {
    const val EDITS = ".edits"
    const val SYNC = ".sync"
  }
}

/** Process-wide draft stores, so a draft outlives the screen it was typed on. Pass the app's own to outlive a relaunch. */
object ComposerDrafts {
  val preferences = Preferences(InMemoryKeyValueStore())
  val images = DraftAttachments()
}
