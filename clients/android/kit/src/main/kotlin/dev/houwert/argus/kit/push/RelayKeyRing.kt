package dev.houwert.argus.kit.push

import dev.houwert.argus.kit.crypto.ArgusBase64
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.Serializable

/** The two keys this install hands to computers: one seals notifications, the other proves senders to the relay. Both 32 bytes, base64. */
@Serializable
data class RelayKeys(val pushKey: String, val authKey: String) {
  companion object {
    fun mint(): RelayKeys = RelayKeys(randomKey(), randomKey())

    private fun randomKey(): String = ArgusBase64.encode(ByteArray(32).also(SecureRandom()::nextBytes))
  }
}

/**
 * This install's relay keys, plus the ones it stopped using and still has to take back from each relay.
 * Every computer the phone paired with holds the current keys, so dropping one means minting new ones;
 * the old auth key is then revoked at every relay it was registered with.
 */
@Serializable
data class RelayKeyRing(
  val current: RelayKeys,
  /** Relay URL to auth keys replaced but not yet revoked there. */
  val retired: Map<String, List<String>> = emptyMap(),
  /** Every relay this install registered with. */
  val relays: List<String> = emptyList(),
) {
  /** Fresh keys; the old auth key is queued for revoking at every known relay. */
  fun rotated(next: RelayKeys = RelayKeys.mint()): RelayKeyRing =
    copy(current = next, retired = relays.associateWith { (retired[it] ?: emptyList()) + current.authKey } + retired.filterKeys { it !in relays })

  fun registered(relay: String): RelayKeyRing = if (relay in relays) this else copy(relays = relays + relay)

  /** The relay acknowledged revoking [authKey]. */
  fun revoked(authKey: String, relay: String): RelayKeyRing {
    val left = (retired[relay] ?: emptyList()) - authKey
    return copy(retired = if (left.isEmpty()) retired - relay else retired + (relay to left))
  }
}

/** Request signatures the push relay checks. Must match `signingString` there. */
object RelaySigning {
  fun signature(authKey: String, action: String, service: String, token: String, timestamp: Long, body: String): String? {
    val key = ArgusBase64.decode(authKey) ?: return null
    val digest = MessageDigest.getInstance("SHA-256").digest(body.encodeToByteArray()).joinToString("") { "%02x".format(it) }
    val message = listOf(action, service, token, timestamp.toString(), digest).joinToString("\n")
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }
    return ArgusBase64.encode(mac.doFinal(message.encodeToByteArray()))
  }
}
