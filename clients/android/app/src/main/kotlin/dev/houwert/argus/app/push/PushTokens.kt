package dev.houwert.argus.app.push

import android.content.Context
import com.google.android.gms.tasks.Task
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import dev.houwert.argus.app.BuildConfig
import dev.houwert.argus.kit.push.RelayKeyRing
import dev.houwert.argus.kit.push.RelayKeys
import dev.houwert.argus.kit.push.RelaySigning
import dev.houwert.argus.kit.storage.SecretStore
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** FCM registration and the relay keys. */
object PushTokens {
  const val SERVICE = "fcm"
  /** The keys alone, as stored before they could be rotated. */
  private const val RELAY_KEYS = "argus.push.keys"
  private const val KEY_RING = "argus.push.ring"
  /** Where keys stored before relays were remembered were registered. */
  private const val DEFAULT_RELAY = "https://houwert.dev/argus/push"
  private val json = Json { ignoreUnknownKeys = true }

  /** False on a build without the Firebase project's config: push is off, everything else works. */
  fun available(context: Context): Boolean =
    BuildConfig.PUSH_CONFIGURED && runCatching { FirebaseApp.getApps(context).isNotEmpty() }.getOrDefault(false)

  /** This install's FCM token, or null when Play services or Firebase can't issue one. */
  suspend fun deviceToken(context: Context): String? {
    if (!available(context)) return null
    return withTimeoutOrNull(10_000) { runCatching { FirebaseMessaging.getInstance().token.await() }.getOrNull() }
  }

  private fun readRing(secrets: SecretStore): RelayKeyRing? {
    secrets.read(KEY_RING)?.let { stored ->
      runCatching { json.decodeFromString(RelayKeyRing.serializer(), stored.decodeToString()) }.getOrNull()?.let { return it }
    }
    val legacy = secrets.read(RELAY_KEYS) ?: return null
    val keys = runCatching { json.decodeFromString(RelayKeys.serializer(), legacy.decodeToString()) }.getOrNull() ?: return null
    return RelayKeyRing(keys, relays = listOf(DEFAULT_RELAY))
  }

  @Synchronized
  private fun updateRing(secrets: SecretStore, change: (RelayKeyRing) -> RelayKeyRing): RelayKeyRing {
    val ring = change(readRing(secrets) ?: RelayKeyRing(RelayKeys.mint()))
    secrets.write(KEY_RING, json.encodeToString(RelayKeyRing.serializer(), ring).encodeToByteArray())
    secrets.delete(RELAY_KEYS)
    return ring
  }

  /** Minted once and kept until a computer is removed; the messaging service runs in this process, so it reads the same store. */
  fun relayKeys(secrets: SecretStore): RelayKeys = readRing(secrets)?.current ?: updateRing(secrets) { it }.current

  fun storedPushKey(secrets: SecretStore): String? = readRing(secrets)?.current?.pushKey

  /**
   * Every computer this phone paired with holds the current keys, so one that is removed could keep
   * pushing with them. New keys stop it: notifications only open with the new push key, and the old
   * auth key is queued to be revoked at each relay ([settleRetiredKeys]).
   */
  fun rotateRelayKeys(secrets: SecretStore) {
    if (readRing(secrets) == null) return
    updateRing(secrets) { it.rotated() }
  }

  fun knownRelays(secrets: SecretStore): List<String> = readRing(secrets)?.relays ?: emptyList()

  fun forgetRelayKeys(secrets: SecretStore) {
    secrets.delete(RELAY_KEYS)
    secrets.delete(KEY_RING)
  }

  /**
   * Move [token] at [relayUrl] onto the current auth key and revoke the ones it replaced. Each old key
   * signs for the new one, since the relay only adds a key to a token on a signature from one it holds.
   */
  suspend fun settleRetiredKeys(secrets: SecretStore, relayUrl: String, token: String) {
    val ring = readRing(secrets) ?: return
    for (retired in ring.retired[relayUrl] ?: emptyList()) {
      registerWithRelay(secrets, relayUrl, token, ring.current.authKey, proveWith = retired)
      if (revokeAtRelay(relayUrl, token, retired)) updateRing(secrets) { it.revoked(retired, relayUrl) }
    }
  }

  enum class RelayResult { Ok, Conflict, Failed }

  private suspend fun post(relayUrl: String, action: String, body: String, signature: String?): Int? = withContext(Dispatchers.IO) {
    runCatching {
      val connection = URL("${relayUrl.trimEnd('/')}/$action").openConnection() as HttpURLConnection
      connection.requestMethod = "POST"
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.doOutput = true
      connection.setRequestProperty("content-type", "application/json")
      signature?.let { connection.setRequestProperty("x-argus-auth", it) }
      connection.outputStream.use { it.write(body.encodeToByteArray()) }
      val status = connection.responseCode
      connection.disconnect()
      status
    }.getOrNull()
  }

  private suspend fun revokeAtRelay(relayUrl: String, token: String, authKey: String): Boolean {
    val ts = System.currentTimeMillis()
    val signature = RelaySigning.signature(authKey, "revoke", SERVICE, token, ts, "") ?: return false
    val body = buildJsonObject {
      put("token", token)
      put("service", SERVICE)
      put("ts", ts)
    }.toString()
    return post(relayUrl, "revoke", body, signature) in 200..299
  }

  /**
   * The relay must know the auth key before the desktop pushes, or it has nothing to verify the
   * signature against. [proveWith]: a key the relay already holds for this token, signing for a new one.
   */
  suspend fun registerWithRelay(
    secrets: SecretStore,
    relayUrl: String,
    token: String,
    authKey: String,
    proveWith: String? = null,
  ): RelayResult {
    val ts = System.currentTimeMillis()
    val body = buildJsonObject {
      put("token", token)
      put("service", SERVICE)
      put("auth_key", authKey)
      put("ts", ts)
    }.toString()
    val signature = proveWith?.let { RelaySigning.signature(it, "register", SERVICE, token, ts, authKey) }
    val status = post(relayUrl, "register", body, signature)
    return when {
      status != null && status in 200..299 -> RelayResult.Ok.also { updateRing(secrets) { it.registered(relayUrl) } }
      // A previous install claimed this token; the relay expires registrations, so this resolves itself.
      status == 409 -> RelayResult.Conflict
      else -> RelayResult.Failed
    }
  }
}

private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { continuation ->
  addOnCompleteListener { task ->
    if (task.isSuccessful) continuation.resume(task.result) else continuation.resumeWith(Result.failure(task.exception ?: IllegalStateException("task failed")))
  }
}
