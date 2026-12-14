package dev.houwert.argus.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.CiDispatchValues
import dev.houwert.argus.kit.protocol.generated.CiDispatchForm
import dev.houwert.argus.kit.protocol.generated.CiDispatchInput
import dev.houwert.argus.kit.protocol.generated.CiDispatchInputType
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * A workflow's `workflow_dispatch` inputs as a form: a text field, a switch for a boolean, a number
 * field, a menu for a choice. Required ones are marked; [problems] names the ones to fix.
 */
@Composable
fun CiDispatchFormView(
  form: CiDispatchForm,
  values: CiDispatchValues,
  onChange: (CiDispatchValues) -> Unit,
  modifier: Modifier = Modifier,
  problems: List<String> = emptyList(),
) {
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
    if (form.unreadable) {
      Banner("Argus couldn't read this workflow's inputs, so it runs with none and GitHub uses their defaults.", tone = Tone.Warning)
    } else if (form.inputs.isEmpty()) {
      MutedText("This workflow takes no inputs.")
    }
    for (input in form.inputs) {
      DispatchInput(input, values[input.name], input.name in problems) { onChange(values.with(input.name, it)) }
    }
  }
}

@Composable
private fun DispatchInput(input: CiDispatchInput, value: String, problem: Boolean, onChange: (String) -> Unit) {
  val theme = ArgusTheme.colors
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    if (input.type == CiDispatchInputType.boolean) {
      Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        InputLabel(input, Modifier.weight(1f))
        ArgusSwitch(value == "true", { onChange(it.toString()) })
      }
    } else {
      InputLabel(input)
      when (input.type) {
        CiDispatchInputType.choice -> MenuChip(
          input.name, value, input.options.map { PickerOption(it, it) }, onChange, mono = true,
        )
        CiDispatchInputType.number -> ThemedTextField(value, onChange, input.default.ifEmpty { "A number" }, keyboard = TextKeyboard.DecimalPad, mono = true)
        else -> ThemedTextField(
          value, onChange, input.default.ifEmpty { if (input.type == CiDispatchInputType.environment) "Environment name" else "Value" },
          mono = true, input = TextInput.Code,
        )
      }
    }
    if (input.description.isNotBlank() && input.description != input.name) MutedText(input.description)
    if (problem) {
      Text(
        if (input.type == CiDispatchInputType.number && value.isNotBlank()) "Must be a number." else "Required.",
        color = theme.error, style = argusFont(12),
      )
    }
  }
}

@Composable
private fun InputLabel(input: CiDispatchInput, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Row(modifier, horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(input.name, color = theme.text, style = argusFont(14, FontWeight.Medium, mono = true))
    if (input.required) Text("Required", color = theme.textMuted, style = argusFont(11))
  }
}

/**
 * Where a workflow runs: any branch or tag, typed; [suggestions] (the session's branch, ones seen
 * in runs) fill it in with a tap but never limit it.
 */
@Composable
fun CiRefField(value: String, onChange: (String) -> Unit, suggestions: List<String>, modifier: Modifier = Modifier) {
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    ThemedTextField(value, onChange, "main, v1.4.0", mono = true, input = TextInput.Code)
    val others = suggestions.filter { it != value.trim() }.take(6)
    if (others.isNotEmpty()) {
      FlowRow(spacing = 6.dp, rowSpacing = 6.dp, packed = true) {
        for (ref in others) Chip(ref, icon = Icon.branch, mono = true) { onChange(ref) }
      }
    }
  }
}

/** A workflow file's path and the commit or ref it's shown at, above its contents. */
@Composable
fun CiWorkflowFileHeader(path: String, ref: String, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    androidx.compose.material3.Icon(Icon.file, null, Modifier.size(14.dp), tint = theme.textSecondary)
    Text(path, Modifier.weight(1f), color = theme.text, style = argusFont(12, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
    Text(if (ref.length == 40 && ref.all { it.isLetterOrDigit() }) ref.take(7) else ref, color = theme.textMuted, style = argusFont(12, mono = true), maxLines = 1)
  }
}
