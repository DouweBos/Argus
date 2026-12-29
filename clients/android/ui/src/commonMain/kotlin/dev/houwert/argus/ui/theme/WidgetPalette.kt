package dev.houwert.argus.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import dev.houwert.argus.kit.protocol.generated.WidgetAccent
import dev.houwert.argus.kit.protocol.generated.WidgetTone

/**
 * Custom widgets' named accents and status tones, both schemes spelled out; the in-app renderer and
 * Argus Custom on the Home Screen both read them. Light shades are deeper so text holds on the tint.
 */
object WidgetPalette {
  fun accent(accent: WidgetAccent, dark: Boolean): Color = hex(
    when (accent) {
      WidgetAccent.blue -> if (dark) 0x0A84FF else 0x0062CC
      WidgetAccent.graphite -> if (dark) 0x98989D else 0x5E5E63
      WidgetAccent.green -> if (dark) 0x30D158 else 0x1E7E34
      WidgetAccent.indigo -> if (dark) 0x7D7AFF else 0x4B48C9
      WidgetAccent.orange -> if (dark) 0xFF9F0A else 0xC25100
      WidgetAccent.pink -> if (dark) 0xFF4F79 else 0xC8174A
      WidgetAccent.purple -> if (dark) 0xBF5AF2 else 0x8540A8
      WidgetAccent.red -> if (dark) 0xFF453A else 0xC9150B
      WidgetAccent.teal -> if (dark) 0x40C8E0 else 0x00728F
      WidgetAccent.yellow -> if (dark) 0xFFD60A else 0x9A6A00
      else -> if (dark) 0x0A84FF else 0x0062CC
    },
  )

  /** The widget's surface: the accent washed into the scheme's card colour. */
  fun background(accent: WidgetAccent, dark: Boolean): Color =
    lerp(if (dark) hex(0x1C1C1E) else hex(0xFFFFFF), accent(accent, dark), if (dark) 0.16f else 0.09f)

  fun text(dark: Boolean): Color = if (dark) hex(0xF5F5F7) else hex(0x1C1C1E)

  fun secondaryText(dark: Boolean): Color = if (dark) hex(0xEBEBF5, 0.62f) else hex(0x3C3C43, 0.66f)

  /** ok green, warn orange, fail red, neutral the secondary text. */
  fun tone(tone: WidgetTone?, dark: Boolean): Color = when (tone) {
    WidgetTone.ok -> hex(if (dark) 0x30D158 else 0x1E7E34)
    WidgetTone.warn -> hex(if (dark) 0xFF9F0A else 0xC25100)
    WidgetTone.fail -> hex(if (dark) 0xFF453A else 0xC9150B)
    else -> secondaryText(dark)
  }

  /** Behind a badge's label: its tone, faint. */
  fun toneFill(tone: WidgetTone?, dark: Boolean): Color = tone(tone, dark).copy(alpha = if (dark) 0.2f else 0.13f)
}
