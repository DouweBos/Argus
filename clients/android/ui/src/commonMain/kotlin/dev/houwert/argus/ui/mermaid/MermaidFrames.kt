package dev.houwert.argus.ui.mermaid

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import dev.houwert.argus.ui.platform.fullScreenDialogProperties
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.design.ZoomPanImage
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.CodeBlockView
import kotlinx.coroutines.delay

// The chrome around a drawn diagram, shared by each platform's renderer.


/** The frame with a spinner, while the diagram draws. */
@Composable
internal fun MermaidLoading(source: String, modifier: Modifier) {
  val theme = ArgusTheme.colors
  MermaidFrame(source, expand = null, modifier) {
    Box(Modifier.fillMaxWidth().height(96.dp), contentAlignment = Alignment.Center) {
      CircularProgressIndicator(Modifier.size(18.dp), color = theme.textMuted, strokeWidth = 2.dp)
    }
  }
}

@Composable
internal fun MermaidRendered(source: String, png: ByteArray, heightDp: Float, maxHeightDp: Float, modifier: Modifier) {
  var expanded by remember { mutableStateOf(false) }
  val image = dev.houwert.argus.ui.design.rememberPngBitmap(png)
  MermaidFrame(source, expand = { expanded = true }, modifier) {
    // Never past its own size: a small diagram isn't blown up to the column's width.
    ZoomPanImage(image, "Diagram", Modifier.fillMaxWidth().height(minOf(maxHeightDp, heightDp).dp + 24.dp).padding(vertical = 12.dp))
  }
  if (expanded) MermaidExpanded(png, source) { expanded = false }
}

@Composable
internal fun MermaidFailed(source: String, message: String, modifier: Modifier) {
  val theme = ArgusTheme.colors
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
      Icon(Icons.warning, null, Modifier.size(14.dp).padding(top = 1.dp), tint = theme.error)
      SelectionContainer {
        Text("Mermaid couldn't draw this diagram: $message", color = theme.error, style = argusFont(12))
      }
    }
    CodeBlockView(source, language = "mermaid")
  }
}

@Composable
internal fun MermaidFrame(source: String, expand: (() -> Unit)?, modifier: Modifier, content: @Composable () -> Unit) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  Column(modifier.fillMaxWidth().clip(shape).background(theme.bgSecondary).border(1.dp, theme.border, shape)) {
    Row(Modifier.fillMaxWidth().height(28.dp).padding(start = 8.dp, end = 2.dp), verticalAlignment = Alignment.CenterVertically) {
      Text("mermaid", color = theme.textMuted, style = argusFont(10, FontWeight.SemiBold))
      Spacer(Modifier.weight(1f))
      if (expand != null) IconBtn(Icons.expand, "Expand", size = 14.dp, onClick = expand)
      CopySourceButton(source, 14)
    }
    content()
  }
}

/** Copy Source, flipping to a check for a moment once copied. */
@Composable
private fun CopySourceButton(source: String, size: Int) {
  val clipboard = LocalClipboardManager.current
  var copied by remember { mutableStateOf(false) }
  LaunchedEffect(copied) {
    if (!copied) return@LaunchedEffect
    delay(1500)
    copied = false
  }
  IconBtn(if (copied) Icons.check else Icons.copy, "Copy Source", size = size.dp) {
    clipboard.setText(AnnotatedString(source))
    copied = true
  }
}

/** The diagram full screen, for detail too small inline. */
@Composable
private fun MermaidExpanded(png: ByteArray, source: String, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  Dialog(onDismiss, fullScreenDialogProperties()) {
    Column(Modifier.fillMaxSize().background(theme.bg).statusBarsPadding().navigationBarsPadding()) {
      Row(Modifier.fillMaxWidth().height(44.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("Diagram", color = theme.text, style = argusFont(13, FontWeight.SemiBold))
        Spacer(Modifier.weight(1f))
        CopySourceButton(source, 18)
        IconBtn(Icons.close, "Close", size = 18.dp, onClick = onDismiss)
      }
      Box(Modifier.fillMaxWidth().height(1.dp).background(theme.border))
      ZoomPanImage(png, "Diagram", Modifier.fillMaxSize())
    }
  }
}
