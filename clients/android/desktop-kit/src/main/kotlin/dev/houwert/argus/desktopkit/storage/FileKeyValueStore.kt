package dev.houwert.argus.desktopkit.storage

import dev.houwert.argus.kit.storage.KeyValueStore
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject

/**
 * The app's preferences as one JSON file, written whole on every change (a temp file, then a
 * rename). `java.util.prefs` caps a value at 8 KB, which a composer draft can pass.
 */
class FileKeyValueStore(private val file: File) : KeyValueStore {
  private val values: MutableMap<String, String> = load(file)

  @Synchronized
  override fun string(key: String): String? = values[key]

  @Synchronized
  override fun set(key: String, value: String?) {
    if (values[key] == value) return
    if (value == null) values.remove(key) else values[key] = value
    save()
  }

  private fun save() {
    runCatching {
      file.parentFile?.mkdirs()
      val temp = File(file.path + ".tmp")
      temp.writeText(Json.encodeToString(JsonObject.serializer(), JsonObject(values.mapValues { JsonPrimitive(it.value) })))
      Files.move(temp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }
  }

  private companion object {
    fun load(file: File): MutableMap<String, String> = runCatching {
      Json.parseToJsonElement(file.readText()).jsonObject
        .mapNotNull { (key, value) -> (value as? JsonPrimitive)?.contentOrNull?.let { key to it } }
        .toMap(LinkedHashMap())
    }.getOrElse { LinkedHashMap() }
  }
}
