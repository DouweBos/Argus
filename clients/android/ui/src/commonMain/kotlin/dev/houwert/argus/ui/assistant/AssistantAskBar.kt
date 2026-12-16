package dev.houwert.argus.ui.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.KeyHint
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * Home's line to the assistant: type, send, and its sheet opens with the answer.
 * [onOpen] opens the ongoing chat without a new question; null hides its button. [shortcut], the desktop's key for the
 * assistant, shows while the field is empty.
 */
@Composable
fun AssistantAskBar(
  modifier: Modifier = Modifier,
  placeholder: String = "Ask Argus to change a setting",
  shortcut: String? = null,
  onOpen: (() -> Unit)? = null,
  onAsk: (String) -> Unit,
) {
  val theme = ArgusTheme.colors
  val shape = RoundedCornerShape(ArgusMetrics.radius)
  var text by rememberSaveable { mutableStateOf("") }
  fun ask() {
    val question = text.trim()
    if (question.isEmpty()) return
    text = ""
    onAsk(question)
  }
  Row(
    modifier.clip(shape).background(theme.bgSecondary).border(1.dp, theme.border, shape).padding(horizontal = 14.dp, vertical = 11.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(Icon.assistant, null, Modifier.size(18.dp), tint = theme.accent)
    BasicTextField(
      text, { text = it }, Modifier.weight(1f), singleLine = true,
      textStyle = argusFont(15).copy(color = theme.text), cursorBrush = SolidColor(theme.accent),
      keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
      keyboardActions = KeyboardActions(onSend = { ask() }),
      decorationBox = { field ->
        Box {
          if (text.isEmpty()) Text(placeholder, color = theme.textMuted, style = argusFont(15))
          field()
        }
      },
    )
    if (text.isNotBlank()) {
      val interaction = rememberInteraction()
      Icon(
        Icon.send, "Ask",
        Modifier.size(24.dp).argusClickable(interaction, shape = RoundedCornerShape(50), label = "Ask") { ask() },
        tint = theme.accent,
      )
    } else if (shortcut != null) {
      KeyHint(shortcut)
    } else if (onOpen != null) {
      val interaction = rememberInteraction()
      Icon(
        Icon.chat, "Open the assistant's chat",
        Modifier.size(22.dp).argusClickable(interaction, shape = RoundedCornerShape(50), label = "Open the assistant's chat") { onOpen() },
        tint = theme.textSecondary,
      )
    }
  }
}
