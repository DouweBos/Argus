package dev.houwert.argus.desktop.runtime.terminal

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.awt.SwingPanel
import androidx.compose.ui.graphics.Color
import com.jediterm.terminal.TerminalColor
import com.jediterm.terminal.TextStyle
import com.jediterm.terminal.emulator.ColorPalette
import com.jediterm.terminal.ui.JediTermWidget
import com.jediterm.terminal.ui.settings.DefaultSettingsProvider
import dev.houwert.argus.core.terminals.TerminalFeed
import dev.houwert.argus.core.terminals.TerminalsStore
import dev.houwert.argus.ui.theme.ArgusTheme
import java.awt.Font
import javax.swing.SwingUtilities

/**
 * One host terminal drawn by JediTerm: what it printed so far is replayed on attach, then output
 * streams live; keys, pastes and size go back to the PTY. Copy and paste are JediTerm's own
 * (Ctrl+Shift+C / V on Windows and Linux, right-click menu everywhere).
 */
@Composable
fun TerminalSurface(terminals: TerminalsStore, terminalId: String, title: String, modifier: Modifier = Modifier) {
  val dark = ArgusTheme.colors.isDark
  val palette = if (dark) TerminalPalette.dark else TerminalPalette.light
  val connector = remember(terminalId) {
    HostTtyConnector(
      title,
      write = { bytes -> SwingUtilities.invokeLater { terminals.write(terminalId, bytes) } },
      resize = { cols, rows -> SwingUtilities.invokeLater { terminals.resize(terminalId, cols, rows) } },
    )
  }
  val widget = remember(terminalId, dark) {
    JediTermWidget(80, 24, ArgusTerminalSettings(palette)).apply {
      setTtyConnector(connector)
      start()
    }
  }
  DisposableEffect(terminalId) {
    val detach = terminals.attach(terminalId) { output ->
      connector.accept(output)
      // The PTY may have been drawn at another size before we attached.
      if (output == TerminalFeed.Output.Reset) connector.size?.let { terminals.resize(terminalId, it.columns, it.rows) }
    }
    onDispose {
      detach()
      connector.close()
    }
  }
  DisposableEffect(widget) {
    SwingUtilities.invokeLater { widget.requestFocusInWindow() }
    onDispose { widget.stop() }
  }
  SwingPanel(
    background = Color(palette.background or (0xff shl 24)),
    modifier = modifier,
    factory = { widget },
  )
}

/** Each platform's own terminal font when installed, so prompt glyphs render as they do there. */
private val monospaced: String by lazy {
  val installed = java.awt.GraphicsEnvironment.getLocalGraphicsEnvironment().availableFontFamilyNames.toSet()
  listOf("Cascadia Mono", "Consolas", "JetBrains Mono", "DejaVu Sans Mono", "Ubuntu Mono", "Menlo").firstOrNull { it in installed } ?: Font.MONOSPACED
}

/** The Mac's look: its palette, a 13pt monospaced font, 5000 lines of scrollback, no beep. */
private class ArgusTerminalSettings(private val palette: TerminalPalette) : DefaultSettingsProvider() {
  override fun getTerminalColorPalette(): ColorPalette = palette
  override fun getDefaultStyle(): TextStyle = palette.defaultStyle
  override fun getSelectionColor(): TextStyle = palette.selectionStyle
  override fun getDefaultForeground(): TerminalColor = TerminalColor(TerminalPalette.color(palette.foreground))
  override fun getDefaultBackground(): TerminalColor = TerminalColor(TerminalPalette.color(palette.background))
  override fun getTerminalFont(): Font = Font(monospaced, Font.PLAIN, terminalFontSize.toInt())
  override fun getTerminalFontSize(): Float = 13f
  override fun getBufferMaxLinesCount(): Int = 5000
  override fun audibleBell(): Boolean = false
  override fun useInverseSelectionColor(): Boolean = false
}
