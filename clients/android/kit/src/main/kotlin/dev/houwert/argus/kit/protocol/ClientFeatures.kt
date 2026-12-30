package dev.houwert.argus.kit.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

/**
 * What this client reads beyond the baseline protocol, declared with `connection.features` as the
 * first frame of every connection so the host can send newer shapes. Older hosts answer it with an error, ignored.
 */
object ClientFeatures {
  const val METHOD = "connection.features"
  /** Transcript images carry `sha256` and size and are fetched through `agents.chat_image`. */
  const val IMAGE_REFS = "image_refs"
  val ALL = listOf(IMAGE_REFS)

  /** Fire and forget: nothing waits on its answer, and the host serves requests in order. */
  fun request(seq: Int, features: List<String>): String = ProtocolJson.json.encodeToString(
    RequestEnvelope.serializer(),
    RequestEnvelope(
      seq = seq, id = "features$seq", method = METHOD,
      params = buildJsonObject { put("features", JsonArray(features.map(::JsonPrimitive))) },
    ),
  )
}
