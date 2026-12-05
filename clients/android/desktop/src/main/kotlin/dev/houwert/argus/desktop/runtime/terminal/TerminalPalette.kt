package dev.houwert.argus.desktop.runtime.terminal

import com.jediterm.core.Color
import com.jediterm.terminal.TerminalColor
import com.jediterm.terminal.TextStyle
import com.jediterm.terminal.emulator.ColorPalette

/** The Mac app's terminal palettes, so a shell looks the same in every Argus. */
internal class TerminalPalette(
  val background: Int,
  val foreground: Int,
  val selection: Int,
  /** Black, red, green, yellow, blue, magenta, cyan, white, then the brights. */
  private val ansi: List<Int>,
) : ColorPalette() {
  override fun getForegroundByColorIndex(index: Int): Color = color(ansi[index.coerceIn(0, 15)])

  override fun getBackgroundByColorIndex(index: Int): Color = color(ansi[index.coerceIn(0, 15)])

  val defaultStyle: TextStyle get() = TextStyle(TerminalColor(color(foreground)), TerminalColor(color(background)))
  val selectionStyle: TextStyle get() = TextStyle(TerminalColor(color(foreground)), TerminalColor(color(selection)))

  companion object {
    fun color(rgb: Int) = Color(rgb shr 16 and 0xff, rgb shr 8 and 0xff, rgb and 0xff)

    val dark = TerminalPalette(
      background = 0x202020, foreground = 0xe8e8e8, selection = 0x383838,
      ansi = listOf(
        0x303030, 0xa05050, 0x509050, 0xb8a050, 0x5a8ab0, 0xa06090, 0x509090, 0xb0b0b0,
        0x505050, 0xa05050, 0x509050, 0xb8a050, 0x5a8ab0, 0xa06090, 0x509090, 0xe8e8e8,
      ),
    )

    val light = TerminalPalette(
      background = 0xffffff, foreground = 0x0d0d14, selection = 0xd0d3da,
      ansi = listOf(
        0x2f2f40, 0xb3261e, 0x00704a, 0x8a6300, 0x1f5ea8, 0x8a3a80, 0x0f6b78, 0x5c5c72,
        0x5c5c72, 0xc53030, 0x0b8a5c, 0xa67400, 0x2a6fc0, 0xa14a98, 0x177c8c, 0x0d0d14,
      ),
    )
  }
}
