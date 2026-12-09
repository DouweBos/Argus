package dev.houwert.argus.ui.composer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.isAvailable
import dev.houwert.argus.core.automations.pickerHint
import dev.houwert.argus.kit.protocol.generated.RunnerIcon
import dev.houwert.argus.ui.components.ChromeSearchField
import dev.houwert.argus.ui.components.ContextCardDivider
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.icons.RunnerIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** One runner in a [RunnerTabRow]; a disabled one says why in [hint]. */
data class RunnerTab(val id: String, val name: String, val icon: RunnerIcon?, val enabled: Boolean = true, val hint: String? = null)

/** Icon-only runner marks, the browsed one on a filled square, with an optional trailing action. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RunnerTabRow(
  tabs: List<RunnerTab>,
  selected: String,
  onSelect: (RunnerTab) -> Unit,
  modifier: Modifier = Modifier,
  trailing: (@Composable () -> Unit)? = null,
) {
  val theme = ArgusTheme.colors
  Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
    for (tab in tabs) {
      val interaction = rememberInteraction()
      val shape = RoundedCornerShape(7.dp)
      val isSelected = tab.id == selected
      val fill = when {
        isSelected -> theme.selection
        tab.enabled && interaction.hovered -> theme.bgHover
        else -> Color.Transparent
      }
      val label = listOfNotNull(tab.name, tab.hint).joinToString(", ")
      TooltipBox(TooltipDefaults.rememberPlainTooltipPositionProvider(), { PlainTooltip { Text(label) } }, rememberTooltipState()) {
        Box(
          Modifier.size(30.dp).alpha(if (tab.enabled) 1f else 0.4f)
            .argusClickable(interaction, tab.enabled, shape, Role.Tab, label = label, ripple = false) { onSelect(tab) }
            .background(fill, shape)
            .clearAndSetSemantics {
              contentDescription = label
              role = Role.Tab
              this.selected = isSelected
            },
          contentAlignment = Alignment.Center,
        ) {
          RunnerIcon(tab.icon, size = 16.dp, tint = if (isSelected) theme.text else theme.textSecondary)
        }
      }
    }
    Spacer(Modifier.weight(1f))
    trailing?.invoke()
  }
}

/** A model row: plain text, the current one on a filled rounded row. */
@Composable
fun ModelPickerRow(row: ModelPicker.Row, current: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(7.dp)
  val fill = when {
    current -> theme.selection
    interaction.hovered || interaction.pressed -> theme.bgHover
    else -> Color.Transparent
  }
  Row(
    Modifier.fillMaxWidth().heightIn(min = 32.dp)
      .argusClickable(interaction, shape = shape, role = Role.RadioButton, label = row.title, ripple = false, onClick = onClick)
      .background(fill, shape)
      .semantics { selected = current }
      .padding(horizontal = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(row.title, Modifier.weight(1f, fill = false), color = theme.text, style = argusFont(14), maxLines = 1, overflow = TextOverflow.Ellipsis)
    row.hint?.let { Text(it, color = theme.textMuted, style = argusFont(13), maxLines = 1) }
  }
}

/** "Effort  High >": opens the levels, beside the panel or in its place. */
@Composable
fun ModelPickerSubmenuRow(title: String, value: String, open: Boolean = false, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(7.dp)
  Row(
    Modifier.fillMaxWidth().heightIn(min = 32.dp)
      .argusClickable(interaction, shape = shape, label = "$title: $value", ripple = false, onClick = onClick)
      .background(if (open || interaction.hovered || interaction.pressed) theme.bgHover else Color.Transparent, shape)
      .padding(horizontal = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(title, Modifier.weight(1f), color = theme.text, style = argusFont(14))
    Text(value, color = theme.textMuted, style = argusFont(13))
    Icon(Icon.chevronRight, null, Modifier.size(12.dp), tint = theme.textMuted)
  }
}

/** The effort picker's value for "no level": the CLI default. */
internal const val DEFAULT_EFFORT = ""

/** Default, then the model's levels; the current one highlighted. */
@Composable
fun EffortLevelList(composer: ComposerModel, onPicked: () -> Unit, modifier: Modifier = Modifier) {
  composer.observe()
  Column(modifier.padding(6.dp)) {
    for (level in listOf(DEFAULT_EFFORT) + composer.effortLevels) {
      val row = ModelPicker.Row(level, ComposerEffort.label(level.ifEmpty { null }))
      ModelPickerRow(row, current = (composer.effort ?: DEFAULT_EFFORT) == level) {
        composer.setEffort(level.ifEmpty { null })
        onPicked()
      }
    }
  }
}

/**
 * The composer's one runner-and-model picker: search, runner tabs (on a start), the browsed
 * runner's models, and effort. [onEffort] opens the levels in the panel's place (the phone); null
 * drops them beside the row (the desktop). [onCompare] adds the compare button to the tab row.
 */
@Composable
fun ModelPickerPanel(
  composer: ComposerModel,
  onDone: () -> Unit,
  modifier: Modifier = Modifier,
  focusSearch: Boolean = false,
  initialQuery: String = "",
  listMaxHeight: Dp = 320.dp,
  onEffort: (() -> Unit)? = null,
  onCompare: (() -> Unit)? = null,
  effortMenu: @Composable (open: Boolean, onClose: () -> Unit) -> Unit = { _, _ -> },
) {
  composer.observe()
  var query by remember(composer) { mutableStateOf(initialQuery) }
  var browsed by remember(composer) { mutableStateOf(composer.effectiveRunnerId) }
  var effortOpen by remember(composer) { mutableStateOf(false) }
  val focus = remember { FocusRequester() }
  if (focusSearch) LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }

  Column(modifier.padding(6.dp)) {
    ChromeSearchField(
      query, { query = it }, Modifier.fillMaxWidth().padding(horizontal = 2.dp), placeholder = "Search agents and models",
      fieldModifier = Modifier.focusRequester(focus),
    )
    Spacer(Modifier.height(4.dp))
    Column(Modifier.heightIn(max = listMaxHeight).verticalScroll(rememberScrollState())) {
      if (query.isNotBlank()) {
        SearchResults(composer, query, onDone)
      } else {
        if (composer.offersRunnerTabs) {
          // A runner whose CLI is missing can't be browsed; its tab says why.
          val tabs = composer.host.runners.value.map { runner ->
            RunnerTab(runner.id, runner.displayName, runner.icon, runner.isAvailable, if (runner.isAvailable) null else runner.pickerHint)
          }
          RunnerTabRow(
            tabs, browsed,
            onSelect = { browsed = it.id },
            Modifier.padding(horizontal = 2.dp, vertical = 2.dp),
            trailing = onCompare?.let { compare -> { FlatIconButton(Icon.compare, "Compare runners", size = 30.dp) { onDone(); compare() } } },
          )
          Spacer(Modifier.height(4.dp))
        }
        val runnerId = if (composer.offersRunnerTabs) browsed else composer.effectiveRunnerId
        val isCurrent = runnerId == composer.effectiveRunnerId
        val current = if (isCurrent) composer.currentModelValue else null
        for (row in ModelPicker.rows(composer.runnerModels(runnerId))) {
          ModelPickerRow(row, current = isCurrent && row.value == current) {
            composer.pickModel(runnerId, row.value)
            onDone()
          }
        }
      }
    }
    if (composer.effortLevels.isNotEmpty() && query.isBlank()) {
      ContextCardDivider(Modifier.padding(vertical = 2.dp))
      Box {
        ModelPickerSubmenuRow("Effort", ComposerEffort.label(composer.effort), open = effortOpen) {
          if (onEffort != null) onEffort() else effortOpen = true
        }
        effortMenu(effortOpen) { effortOpen = false }
      }
    }
  }
}

@Composable
private fun SearchResults(composer: ComposerModel, query: String, onDone: () -> Unit) {
  val theme = ArgusTheme.colors
  val groups = composer.modelSearch(query)
  if (groups.isEmpty()) {
    Text("No matches", Modifier.padding(horizontal = 10.dp, vertical = 8.dp), color = theme.textMuted, style = argusFont(13))
    return
  }
  val effective = composer.effectiveRunnerId
  val current = composer.currentModelValue
  for (group in groups) {
    Row(
      Modifier.fillMaxWidth().padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 2.dp),
      horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
      RunnerIcon(group.runner.runner?.icon, size = 12.dp, tint = theme.textMuted)
      Text(group.runner.name, color = theme.textMuted, style = argusFont(12))
    }
    for (row in group.rows) {
      ModelPickerRow(row, current = group.runner.id == effective && row.value == current) {
        composer.pickModel(group.runner.id, row.value, fromSearch = true)
        onDone()
      }
    }
  }
}

/** The pill: the runner's mark and the model's short name. */
@Composable
fun ComposerModelPill(composer: ComposerModel, open: Boolean = false, onClick: () -> Unit) {
  composer.observe()
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(6.dp)
  val enabled = composer.isEnabled
  val active = (interaction.pressed || open) && enabled
  val tint = when {
    !enabled -> theme.textMuted
    active -> theme.text
    else -> theme.textSecondary
  }
  val runnerName = composer.effectiveRunner?.displayName ?: ModelPicker.RunnerRef(composer.effectiveRunnerId, null).name
  val title = composer.modelPillTitle
  Row(
    Modifier.height(ComposerMetrics.pillHeight)
      .argusClickable(interaction, enabled, shape, label = "Model: $runnerName, $title", onClick = onClick)
      .background(if (active) theme.selection else Color.Transparent, shape)
      .padding(horizontal = 7.dp)
      .clearAndSetSemantics {
        contentDescription = "Model: $runnerName, $title"
        role = Role.Button
      },
    horizontalArrangement = Arrangement.spacedBy(5.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    RunnerIcon(composer.effectiveRunner?.icon, size = 14.dp, tint = tint)
    Text(title, color = tint, style = argusFont(14), maxLines = 1)
  }
}

/** Width of the desktop's floating panel. */
val ModelPickerPanelWidth: Dp = 280.dp

/** A sub-list's title with a way back to the panel. */
@Composable
fun ModelPickerSubpageHeader(title: String, onBack: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    Modifier.fillMaxWidth().heightIn(min = 40.dp)
      .argusClickable(interaction, shape = RoundedCornerShape(7.dp), label = "Back", onClick = onBack)
      .padding(horizontal = 10.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(Icon.chevronLeft, "Back", Modifier.size(14.dp), tint = theme.textSecondary)
    Text(title, color = theme.text, style = argusFont(15))
  }
}
