package dev.houwert.argus.ui.automations

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.automations.AutomationSections
import dev.houwert.argus.core.automations.TrackRecordFunnel
import dev.houwert.argus.core.routing.AutomationSection
import dev.houwert.argus.kit.protocol.generated.RemoteAutomationMemory
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsLinkRow
import dev.houwert.argus.ui.components.SettingsValueRow
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/**
 * Proposed → Kept → Merged as one bar with its counts, then the dismissed proposals, muted, at
 * most three until Show All. [all] is every dismissal, newest first.
 */
@Composable
fun AutomationTrackRecordFunnel(funnel: TrackRecordFunnel, all: List<TrackRecordFunnel.Dismissal>, onShowAll: () -> Unit) {
  val theme = ArgusTheme.colors
  var expanded by rememberSaveable { mutableStateOf(false) }
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    OverviewSectionTitle("Track record")
    val proposed = funnel.proposed.coerceAtLeast(1).toFloat()
    Box(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)).background(theme.bgTertiary)) {
      Box(Modifier.fillMaxWidth(funnel.kept / proposed).fillMaxHeight().background(theme.accent.copy(alpha = 0.45f)))
      Box(Modifier.fillMaxWidth(funnel.merged / proposed).fillMaxHeight().background(theme.success))
    }
    Text(
      "${funnel.proposed} proposed → ${funnel.kept} kept → ${funnel.merged} merged",
      color = theme.textSecondary, style = argusFont(13),
    )
    val shown = if (expanded) all else funnel.dismissals
    for (dismissal in shown) MutedText("${dismissal.title}: ${dismissal.reason}", maxLines = 2)
    if (funnel.moreDismissals > 0 && !expanded) {
      Btn("Show All", tone = ButtonTone.Ghost, small = true, hugs = true) {
        expanded = true
        onShowAll()
      }
    }
  }
}

/** Its memory count and the three newest; Show All opens the Memory page. */
@Composable
fun AutomationMemoryPreview(memories: List<RemoteAutomationMemory>, onShowAll: () -> Unit) {
  val theme = ArgusTheme.colors
  Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    OverviewSectionTitle("Memory", memories.size)
    for (memory in memories.sortedByDescending { it.updatedAt }.take(3)) {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(Icon.model, null, Modifier.size(14.dp), tint = theme.textMuted)
        Text(
          memory.description.ifBlank { memory.name }, Modifier.weight(1f), color = theme.textSecondary, style = argusFont(14),
          maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
      }
    }
    Btn("Show All", tone = ButtonTone.Ghost, small = true, hugs = true, onClick = onShowAll)
  }
}

/**
 * The phone's Settings section at the foot of the Overview: a row per page with its value, a dot
 * when it holds unsaved changes, the warning icon when it can't be saved. A page [canOpen]
 * refuses shows its value without opening.
 */
@Composable
fun AutomationSettingsRows(
  summary: (AutomationSection) -> String?,
  canOpen: (AutomationSection) -> Boolean,
  onOpen: (AutomationSection) -> Unit,
  changed: (AutomationSection) -> Boolean = { false },
  invalid: (AutomationSection) -> Boolean = { false },
) {
  SettingsGroup(title = "Settings") {
    for (section in AutomationSection.entries) {
      val title = AutomationSections.title(section)
      val icon = automationSectionIcon(section)
      val value = summary(section)
      if (canOpen(section)) {
        SettingsLinkRow(title, icon = icon, value = value, leading = { PageRowIcon(section, changed(section), invalid(section)) }) { onOpen(section) }
      } else {
        SettingsValueRow(title, icon = icon, value = value)
      }
    }
  }
}

/**
 * A page's glyph, or the warning icon when invalid; a dot beside it when changed. Without
 * [showsGlyph] (a page list's trailing mark) only the dot or the warning shows.
 */
@Composable
fun PageRowIcon(section: AutomationSection, changed: Boolean, invalid: Boolean, showsGlyph: Boolean = true) {
  val theme = ArgusTheme.colors
  if (!showsGlyph && !changed && !invalid) return
  Box(Modifier.size(if (showsGlyph) 24.dp else 16.dp), contentAlignment = Alignment.Center) {
    when {
      invalid -> Icon(Icon.warning, "Can't be saved", Modifier.size(if (showsGlyph) 20.dp else 14.dp), tint = theme.warning)
      showsGlyph -> Icon(automationSectionIcon(section), null, Modifier.size(20.dp), tint = theme.textSecondary)
    }
    if (changed && !invalid) {
      Box(Modifier.align(if (showsGlyph) Alignment.TopEnd else Alignment.Center).size(7.dp).background(theme.accent, CircleShape).semantics { contentDescription = "Changed" })
    }
  }
}
