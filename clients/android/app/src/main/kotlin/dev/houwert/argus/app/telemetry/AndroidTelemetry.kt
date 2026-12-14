package dev.houwert.argus.app.telemetry

import android.content.Context
import android.os.Build
import com.posthog.PersonProfiles
import com.posthog.PostHog
import com.posthog.android.PostHogAndroid
import com.posthog.android.PostHogAndroidConfig
import dev.houwert.argus.app.BuildConfig
import dev.houwert.argus.kit.storage.Preferences
import dev.houwert.argus.ui.imageeditor.ImageEditorEvents
import java.util.UUID

/** The only file that touches the PostHog SDK; the privacy rules live in [Telemetry]. */
object AndroidTelemetry {
  fun start(context: Context, preferences: Preferences) {
    ImageEditorEvents.sink = {
      Telemetry.capture(TelemetryEvent.ImageEdited(it.done, it.marksBucket, it.cropped, it.rotated, it.redacted, it.drew))
    }
    Telemetry.start(
      preferences,
      connect = connect@{ distinctId ->
        val key = BuildConfig.POSTHOG_KEY
        if (key.isEmpty()) return@connect null
        val config = PostHogAndroidConfig(key, BuildConfig.POSTHOG_HOST).apply {
          captureApplicationLifecycleEvents = false
          captureDeepLinks = false
          captureScreenViews = false
          captureElementInteractions = false
          capturePushNotificationOpened = false
          capturePushNotificationSubscriptions = false
          sessionReplay = false
          preloadFeatureFlags = false
          surveys = false
          personProfiles = PersonProfiles.IDENTIFIED_ONLY
          errorTrackingConfig.autoCapture = false
          errorTrackingConfig.captureNativeCrashes = false
          // Low volume: send each event as it happens rather than lose a batch when the app is killed.
          flushAt = 1
          getAnonymousId = { fallback -> runCatching { UUID.fromString(distinctId) }.getOrDefault(fallback) }
          propertiesSanitizer = com.posthog.PostHogPropertiesSanitizer { props -> props.filterKeys { !isDeviceContext(it) }.toMutableMap() }
        }
        PostHogAndroid.setup(context.applicationContext, config)
        TelemetryClient(
          send = { name, id, properties -> PostHog.capture(event = name, distinctId = id, properties = properties) },
          flush = { PostHog.flush() },
          baseProps = baseProps(context),
          appVersion = BuildConfig.VERSION_NAME,
          heartbeatUrl = "argus-android:///",
        )
      },
      installCrashes = { CrashDiagnostics(context.applicationContext, preferences).also { it.install() } },
    )
  }

  /** Full mode only; the heartbeat skips these so a presence-only install leaks no device detail. */
  private fun baseProps(context: Context): Map<String, Any> = mapOf(
    "app_version" to BuildConfig.VERSION_NAME,
    "build_number" to BuildConfig.VERSION_CODE.toString(),
    "platform" to "android",
    "os_version" to Build.VERSION.RELEASE,
    "sdk_int" to Build.VERSION.SDK_INT,
    // The hardware model (`Pixel 8`), never the name the user gave the phone.
    "device_model" to Build.MODEL,
    "is_debug" to BuildConfig.DEBUG,
    "is_play_store" to isFromPlayStore(context),
    "client" to "android",
  )

  private fun isFromPlayStore(context: Context): Boolean = runCatching {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
    } else {
      @Suppress("DEPRECATION") context.packageManager.getInstallerPackageName(context.packageName)
    } == "com.android.vending"
  }.getOrDefault(false)

  /** The SDK's own device, app, locale and network context, which neither mode promises to send. */
  private fun isDeviceContext(key: String): Boolean =
    key != "\$device_id" && DEVICE_CONTEXT.any { key == it || (it.endsWith('_') && key.startsWith(it)) }

  private val DEVICE_CONTEXT = listOf(
    "\$app_", "\$device_", "\$os_", "\$network_", "\$screen_width", "\$screen_height", "\$screen_density",
    "\$locale", "\$timezone", "\$user_agent", "\$raw_user_agent", "\$is_emulator", "\$is_sideloaded",
  )

}
