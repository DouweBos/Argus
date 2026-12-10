package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.SessionDiffScope
import dev.houwert.argus.kit.protocol.generated.SessionStack
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.StackLayerLabel
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Whether a mode string shows the branch stack: all of it, or one layer. */
fun isStackMode(mode: String): Boolean = mode == SessionDiffScope.Stack.mode || mode.startsWith("layer:")

/** The stack's scopes as menu items: Whole Stack, then each layer bottom first, indented by depth. */
@Composable
fun ColumnScope.StackScopeItems(stack: SessionStack, onPick: (String) -> Unit) {
  DropdownMenuItem({ Text(SessionDiffScope.Stack.title, style = argusFont(15)) }, { onPick(SessionDiffScope.Stack.mode) })
  for (layer in stack.layers) {
    DropdownMenuItem({ StackLayerLabel(layer) }, { onPick(SessionDiffScope.Layer(layer.branch).mode) })
  }
}

/** Which part of the stack: the whole of it by default, or one layer. */
@Composable
internal fun StackPicker(mode: String, stack: SessionStack, onPick: (String) -> Unit) {
  val theme = ArgusTheme.colors
  var open by remember { mutableStateOf(false) }
  val scope = SessionDiffScope.fromMode(mode, emptyList())
  val layer = (scope as? SessionDiffScope.Layer)?.let { picked -> stack.layers.firstOrNull { it.branch == picked.branch } }
  Box {
    val interaction = rememberInteraction()
    Row(
      Modifier.fillMaxWidth().argusClickable(interaction, label = "Pick a layer") { open = true }.padding(vertical = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      if (layer != null) StackLayerLabel(layer.copy(depth = 0), Modifier.weight(1f, fill = false))
      else MutedText("${scope.title} · ${stack.layers.size} layers on ${stack.trunk}", Modifier.weight(1f, fill = false), maxLines = 1)
      Icon(Icons.chevronDown, null, Modifier.size(12.dp), tint = theme.textMuted)
    }
    DropdownMenu(open, { open = false }, containerColor = theme.surface) {
      StackScopeItems(stack) {
        open = false
        onPick(it)
      }
    }
  }
}
