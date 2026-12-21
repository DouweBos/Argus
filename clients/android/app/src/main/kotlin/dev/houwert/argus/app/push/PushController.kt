package dev.houwert.argus.app.push

import dev.houwert.argus.core.account.AccountPushToken
import dev.houwert.argus.core.account.pushRegistered
import dev.houwert.argus.core.account.setPushToken
import android.content.Context
import dev.houwert.argus.app.notifications.Notifier
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.stores.liveBackend
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.NotificationPrefs
import dev.houwert.argus.kit.storage.PreferenceKey
import dev.houwert.argus.kit.storage.SecretStore
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Hands this install's FCM token and its two keys to the connected computer.
 * The relay holds the Firebase credentials but is never trusted with content:
 * one key seals the notification, the other proves which computers may push here.
 */
class PushController(private val context: Context, private val app: AppStore, private val secrets: SecretStore) {
  private val _state = MutableStateFlow(PushState.Off)
  val state: StateFlow<PushState> = _state.asStateFlow()

  val enabled: Boolean get() = app.preferences.string(PreferenceKey.PUSH_ENABLED) != "off"

  suspend fun setEnabled(on: Boolean) {
    app.preferences.set(if (on) "on" else "off", PreferenceKey.PUSH_ENABLED)
    if (!on) app.account.setPushToken(null)
    val backend = app.host.liveBackend ?: return
    if (on) {
      register(backend)
    } else {
      runCatching { backend.request(Methods.DeviceUnregisterPush, MethodsTypes.DeviceUnregisterPushParams()) }
      _state.value = PushState.Off
    }
  }

  /** Alert categories this phone wants; all on until turned off. */
  val alertNeedsYou: Boolean get() = app.preferences.string(PreferenceKey.ALERT_NEEDS_YOU) != "off"
  val alertFinished: Boolean get() = app.preferences.string(PreferenceKey.ALERT_FINISHED) != "off"
  val alertTeammate: Boolean get() = app.preferences.string(PreferenceKey.ALERT_TEAMMATE) != "off"

  /** The computer filters by these before sending, so a muted category never reaches this phone. */
  suspend fun setAlert(needsYou: Boolean? = null, finished: Boolean? = null, teammate: Boolean? = null) {
    needsYou?.let { app.preferences.set(if (it) "on" else "off", PreferenceKey.ALERT_NEEDS_YOU) }
    finished?.let { app.preferences.set(if (it) "on" else "off", PreferenceKey.ALERT_FINISHED) }
    teammate?.let { app.preferences.set(if (it) "on" else "off", PreferenceKey.ALERT_TEAMMATE) }
    app.host.liveBackend?.let { syncAlerts(it) }
  }

  /** Tell the connected computer this phone's choice; other computers hear it when the phone next connects. */
  suspend fun syncAlerts(backend: HostBackend) {
    // An older computer doesn't know the method and sends everything.
    runCatching { backend.request(Methods.DeviceSetNotifications, NotificationPrefs(alertNeedsYou, alertFinished, alertTeammate)) }
  }

  /** FCM rotated the token: tell the connected computer now rather than on the next connection. */
  fun tokenRefreshed() {
    val backend = app.host.liveBackend ?: return
    app.scope.launch { register(backend) }
  }

  suspend fun register(backend: HostBackend) {
    if (!enabled) return run { _state.value = PushState.Off }
    if (!PushTokens.available(context)) return run { _state.value = PushState.Unavailable }
    if (!Notifier.allowed(context)) return run { _state.value = PushState.Denied }
    val token = PushTokens.deviceToken(context) ?: return run { _state.value = PushState.NoToken }

    val keys = PushTokens.relayKeys(secrets)
    // The account seals for every computer on it, including ones this phone never opened.
    app.account.setPushToken(AccountPushToken(token = token, environment = "production", pushKey = keys.pushKey))
    if (app.identity.value?.isAccountHost == true && app.account.pushRegistered) {
      app.preferences.set(token, PreferenceKey.PUSH_TOKEN)
      return run { _state.value = PushState.Registered }
    }

    val info = try {
      backend.request(Methods.DevicePushInfo, MethodsTypes.DevicePushInfoParams())
    } catch (e: Exception) {
      // An older computer doesn't know the method at all.
      _state.value = PushState.Unsupported
      return
    }
    if (!info.configured) return run { _state.value = PushState.Unconfigured }

    info.relayUrl?.let { relay ->
      PushTokens.settleRetiredKeys(secrets, relay, token)
      when (PushTokens.registerWithRelay(secrets, relay, token, keys.authKey)) {
        PushTokens.RelayResult.Conflict -> return run { _state.value = PushState.Conflict }
        PushTokens.RelayResult.Failed -> return run { _state.value = PushState.RelayFailed }
        PushTokens.RelayResult.Ok -> Unit
      }
    }
    _state.value = try {
      backend.request(
        Methods.DeviceRegisterPush,
        MethodsTypes.DeviceRegisterPushParams(
          service = MethodsTypes.DeviceRegisterPushParamsService(PushTokens.SERVICE),
          token = token,
          pushKey = keys.pushKey,
          authKey = keys.authKey,
        ),
      )
      app.preferences.set(token, PreferenceKey.PUSH_TOKEN)
      PushState.Registered
    } catch (e: Exception) {
      PushState.RegistrationRefused
    }
  }

  /**
   * A removed computer still holds this phone's push keys, so mint new ones and take the old auth key
   * back from the relay. The account and the connected computer get the new keys now; other computers
   * on the next connection, and until then the relay refuses their old key.
   */
  suspend fun rotateKeys() {
    PushTokens.rotateRelayKeys(secrets)
    app.preferences.string(PreferenceKey.PUSH_TOKEN)?.let { token ->
      for (relay in PushTokens.knownRelays(secrets)) PushTokens.settleRetiredKeys(secrets, relay, token)
    }
    val backend = app.host.liveBackend
    if (backend != null) {
      register(backend)
    } else if (enabled && Notifier.allowed(context)) {
      PushTokens.deviceToken(context)?.let { token ->
        app.account.setPushToken(AccountPushToken(token = token, environment = "production", pushKey = PushTokens.relayKeys(secrets).pushKey))
      }
    }
  }

  /**
   * Replay answers given from a notification while offline. The gateway only accepts an
   * answer to a prompt it forwarded to this connection, and re-forwards pending ones on
   * subscribe: hence the subscribe, the retries and the unsubscribe afterwards.
   */
  suspend fun flushPendingDecisions(backend: HostBackend) {
    for (decision in app.pendingDecisions.read(hostId = app.activeHostId.value)) {
      backend.subscribe(decision.agentId, true)
      try {
        for (attempt in 0 until 5) {
          if (attempt > 0) delay(400)
          val sent = runCatching {
            backend.request(
              Methods.PermissionRespond,
              MethodsTypes.PermissionRespondParams(
                decision.agentId,
                decision.toolUseId,
                MethodsTypes.PermissionRespondParamsDecision(decision.decision),
              ),
            )
          }.isSuccess
          if (sent) break
        }
      } finally {
        runCatching { backend.subscribe(decision.agentId, false) }
        // Cleared either way: a stale answer is worse than a missing one.
        app.pendingDecisions.clear(decision.key)
      }
    }
  }
}
