package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.delay

/** Where a code block was copied from, for telemetry: a chat, or any other markdown (previews, notebooks, runs). */
enum class CodeCopySurface(val wire: String) { Chat("chat"), Other("other") }

val LocalCodeCopySurface = staticCompositionLocalOf { CodeCopySurface.Other }

/** Told of every code block copy, for the app's telemetry, as `MermaidRenderer.onRender` is. */
object CodeCopy {
  @Volatile var onCopy: ((CodeCopySurface) -> Unit)? = null
}

/**
 * A code block's copy button: a small boxed icon over the block's top trailing corner that copies
 * just its code, with a check for a moment after. Always shown, as a phone has no hover.
 */
@Composable
fun CodeCopyButton(code: String, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val clipboard = LocalClipboardManager.current
  val surface = LocalCodeCopySurface.current
  val interaction = rememberInteraction()
  var copied by remember { mutableStateOf(false) }
  LaunchedEffect(copied) {
    if (copied) {
      delay(1500)
      copied = false
    }
  }
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  // A finger needs the full touch target, not the 24 points it draws.
  Box(
    modifier
      .size(ArgusMetrics.minTouchTarget)
      .argusClickable(interaction, shape = RoundedCornerShape(50), label = "Copy code", ripple = false) {
        clipboard.setText(AnnotatedString(code))
        CodeCopy.onCopy?.invoke(surface)
        copied = true
      },
    contentAlignment = Alignment.Center,
  ) {
    Box(
      Modifier.size(24.dp).background(theme.bgSecondary, shape).border(1.dp, theme.border, shape),
      contentAlignment = Alignment.Center,
    ) {
      Icon(if (copied) Icons.check else Icons.copy, "Copy code", Modifier.size(13.dp), tint = theme.textSecondary)
    }
  }
}
