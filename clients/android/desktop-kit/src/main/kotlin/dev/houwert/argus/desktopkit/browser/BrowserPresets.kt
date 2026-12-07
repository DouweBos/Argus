package dev.houwert.argus.desktopkit.browser

import dev.houwert.argus.kit.protocol.generated.BrowserPreset as WirePreset
import dev.houwert.argus.kit.protocol.generated.BrowserPresetConfig
import dev.houwert.argus.kit.protocol.generated.BrowserPresetScreenPosition

/** The viewport sizes the embedded browser can emulate, as on the Mac, plus a project's own (`browserPresets` in `.argus.json`). */
data class BrowserPreset(val id: String, val label: String, val width: Double, val height: Double, val mobile: Boolean, val userAgent: String) {
  val wire: WirePreset
    get() = WirePreset(height, width, if (mobile) BrowserPresetScreenPosition.mobile else BrowserPresetScreenPosition.desktop, userAgent)

  companion object {
    const val DEFAULT_USER_AGENT =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    val builtIn = listOf(
      BrowserPreset("desktop", "Desktop", 1440.0, 900.0, false, DEFAULT_USER_AGENT),
      BrowserPreset(
        "tablet", "Tablet", 768.0, 1024.0, true,
        "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
      BrowserPreset(
        "mobile", "Mobile", 375.0, 667.0, true,
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    )

    /** A project's presets whose id doesn't shadow a built-in; portrait ones count as mobile. */
    fun custom(configs: List<BrowserPresetConfig>): List<BrowserPreset> =
      configs.filter { config -> builtIn.none { it.id == config.id } }
        .map { BrowserPreset(it.id, it.label ?: it.id, it.width, it.height, it.height > it.width, it.userAgent ?: DEFAULT_USER_AGENT) }

    /** Built-ins first, then the project's; an unknown id is the desktop. */
    fun resolve(id: String, custom: List<BrowserPreset>): BrowserPreset =
      builtIn.firstOrNull { it.id == id } ?: custom.firstOrNull { it.id == id } ?: builtIn[0]

    /** A bare host gets a scheme: `localhost:3000` is http, anything else https. */
    fun normalize(raw: String): String {
      val trimmed = raw.trim()
      if (trimmed.isEmpty()) return ""
      val lower = trimmed.lowercase()
      if (lower.startsWith("http://") || lower.startsWith("https://")) return trimmed
      if (lower.startsWith("localhost") || lower.startsWith("127.0.0.1")) return "http://$trimmed"
      return "https://$trimmed"
    }
  }
}
