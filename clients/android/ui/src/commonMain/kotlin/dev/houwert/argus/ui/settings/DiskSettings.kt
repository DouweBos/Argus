package dev.houwert.argus.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon as MaterialIcon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.settings.DiskUsageFormat
import dev.houwert.argus.core.settings.DiskUsageModel
import dev.houwert.argus.core.settings.WorktreeCleanupFormat
import dev.houwert.argus.core.settings.WorktreeCleanupModel
import dev.houwert.argus.kit.protocol.generated.DiskCategory
import dev.houwert.argus.kit.protocol.generated.DiskCategoryUsage
import dev.houwert.argus.kit.protocol.generated.DiskCleanupPolicy
import dev.houwert.argus.kit.protocol.generated.DiskItem
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsLayout
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsRowIcon
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** A disk policy knob that changed, for telemetry. */
enum class DiskPolicyField { Enabled, PoolMaxFree, PoolIdleDays, AutoPauseIdleDays }

/** What a pending confirm would reclaim: `null` categories is everything. */
private data class ReclaimAsk(val categories: List<DiskCategory>?, val title: String, val message: String)

/**
 * Settings → Worktrees → Disk: what Argus left on the computer, one row per kind, with Reclaim
 * and the policy that reclaims it on its own. Groups are emitted straight into the settings page.
 */
@Composable
fun DiskSettings(
  model: DiskUsageModel,
  canEdit: Boolean = true,
  onChanged: (DiskPolicyField, String) -> Unit = { _, _ -> },
) {
  val usage by model.usage.collectAsState()
  val error by model.error.collectAsState()
  val reclaiming by model.reclaiming.collectAsState()
  val scope = rememberCoroutineScope()
  var expanded by remember { mutableStateOf(emptySet<DiskCategory>()) }
  var ask by remember { mutableStateOf<ReclaimAsk?>(null) }
  val current = usage
  if (current == null) {
    SettingsGroup(title = "Disk") {
      if (error != null) SettingsRow("Couldn't measure the disk", description = error) else SettingsItem { Loading("Measuring disk use") }
    }
    return
  }
  val policy = current.policy
  fun save(next: DiskCleanupPolicy, field: DiskPolicyField, value: String) {
    if (next == policy) return
    scope.launch { if (model.setPolicy(next)) onChanged(field, value) }
  }

  val categories = DiskUsageModel.nonEmpty(current)
  SettingsGroup(title = "Disk", footer = DiskUsageFormat.lastReclaimLine(current)) {
    SettingsToggleRow(
      "Reclaim automatically", policy.enabled, { save(policy.copy(enabled = it), DiskPolicyField.Enabled, "$it") },
      description = "Every six hours, reclaim everything below except released worktree folders.", enabled = canEdit,
    )
    if (categories.isEmpty()) {
      SettingsRow("Nothing to reclaim", description = "Argus hasn't left anything behind on this computer.")
    }
    categories.forEach { category ->
      val open = category.category in expanded
      DiskCategoryRow(category, open) { expanded = if (open) expanded - category.category else expanded + category.category }
      if (open) {
        DiskUsageModel.largest(category).forEach { DiskItemRow(it) }
        val more = category.count - DiskUsageModel.largest(category).size
        SettingsRow(DiskUsageFormat.description(category.category), description = if (more > 0) "And $more more not listed." else null) {
          Btn("Reclaim", tone = ButtonTone.Danger, small = true, hugs = true, enabled = canEdit && !reclaiming) {
            val label = DiskUsageFormat.label(category.category)
            ask = ReclaimAsk(listOf(category.category), "Reclaim $label?", "Removes ${DiskUsageFormat.detail(category)} from the computer.")
          }
        }
      }
    }
    SettingsRow(DiskUsageFormat.total(current), description = "Removes everything listed, released folders included.") {
      Btn(
        "Reclaim", tone = ButtonTone.Danger, small = true, hugs = true, icon = Icon.trash, busy = reclaiming,
        enabled = canEdit && categories.isNotEmpty() && !reclaiming,
      ) {
        val size = WorktreeCleanupFormat.bytes(current.reclaimableBytes)
        ask = ReclaimAsk(null, "Reclaim $size?", "Removes everything listed from the computer. Released worktree folders go too, so the next sessions start with cold build caches.")
      }
    }
  }

  SettingsGroup(
    title = "Paused sessions",
    footer = "A paused session keeps its chats, branch and pull request; Resume checks it out again and runs setup.",
  ) {
    SettingsRow(
      "Pause idle sessions",
      description = "A session nobody has touched for this long is paused when everything in it is pushed: its folder is removed.",
    ) {
      // Older computers don't send it; theirs never pauses on its own.
      val current = policy.autoPauseIdleDays ?: DEFAULT_AUTO_PAUSE_DAYS
      val days = WorktreeCleanupModel.withCurrent(listOf(3L, 7L, 14L, 30L), current, 0L)
      SettingsPicker(
        "Pause idle sessions", current, (listOf(0L) + days).map { PickerOption(it, DiskUsageFormat.unusedAfter(it)) }, canEdit,
      ) { save(policy.copy(autoPauseIdleDays = it), DiskPolicyField.AutoPauseIdleDays, "$it") }
    }
  }

  SettingsGroup(
    title = "Reusable folders",
    footer = "A finished session's folder is reset and kept, so the next session in that project starts with its build caches warm.",
  ) {
    SettingsRow("Folders kept", description = "Per project. Off removes a folder as soon as its session ends.") {
      val counts = WorktreeCleanupModel.withCurrent(listOf(1L, 2L, 4L, 8L), policy.poolMaxFree, 0L)
      SettingsPicker("Folders kept", policy.poolMaxFree, listOf(PickerOption(0L, "Off")) + counts.map { PickerOption(it, "$it") }, canEdit) {
        save(policy.copy(poolMaxFree = it), DiskPolicyField.PoolMaxFree, "$it")
      }
    }
    SettingsRow("Remove unused after", description = "A kept folder no session has taken for this long goes.") {
      val days = WorktreeCleanupModel.withCurrent(listOf(3L, 7L, 14L, 30L), policy.poolIdleDays, 0L)
      SettingsPicker(
        "Remove unused after", policy.poolIdleDays, (listOf(0L) + days).map { PickerOption(it, DiskUsageFormat.unusedAfter(it)) }, canEdit,
      ) { save(policy.copy(poolIdleDays = it), DiskPolicyField.PoolIdleDays, "$it") }
    }
  }

  ask?.let { pending ->
    ConfirmDialog(
      pending.title, "Reclaim", onConfirm = { scope.launch { model.reclaim(pending.categories) } }, onDismiss = { ask = null },
      message = pending.message, destructive = true,
    )
  }
}

/** The computer's default when it predates the setting. */
private const val DEFAULT_AUTO_PAUSE_DAYS = 7L

fun diskCategoryIcon(category: DiskCategory): ImageVector = when (category) {
  DiskCategory.freeSlots -> Icon.folder
  DiskCategory.derivedData -> Icon.drive
  DiskCategory.simulators -> Icon.simulator
  DiskCategory.disposable -> Icon.archive
  else -> Icon.trash
}

/** One kind of leftover: tap to list its largest items. */
@Composable
private fun DiskCategoryRow(usage: DiskCategoryUsage, expanded: Boolean, onToggle: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val label = DiskUsageFormat.label(usage.category)
  Row(
    Modifier
      .fillMaxWidth()
      .heightIn(min = ArgusMetrics.minTouchTarget)
      .argusClickable(interaction, label = if (expanded) "Hide items" else "Show items", onClick = onToggle)
      .background(if (interaction.pressed) theme.bgHover else Color.Transparent)
      .padding(SettingsLayout.rowPadding),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    SettingsRowIcon(diskCategoryIcon(usage.category))
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(label, color = theme.text, style = argusFont(13, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
      Text(DiskUsageFormat.detail(usage), color = theme.textSecondary, style = argusFont(11.5f), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    Text(WorktreeCleanupFormat.bytes(usage.bytes), color = theme.textSecondary, style = argusFont(12))
    MaterialIcon(if (expanded) Icon.chevronDown else Icon.chevronRight, null, Modifier.size(16.dp), tint = theme.textMuted)
  }
}

@Composable
fun DiskItemRow(item: DiskItem) {
  val theme = ArgusTheme.colors
  val size = item.bytes?.let(WorktreeCleanupFormat::bytes) ?: "—"
  Row(
    Modifier
      .fillMaxWidth()
      .padding(SettingsLayout.rowPadding)
      .padding(start = 34.dp)
      .clearAndSetSemantics { contentDescription = listOfNotNull(item.name, item.projectName, size).joinToString(", ") },
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(item.name, color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
      item.projectName?.let { Text(it, color = theme.textSecondary, style = argusFont(11.5f), maxLines = 1, overflow = TextOverflow.Ellipsis) }
    }
    Text(size, color = theme.textSecondary, style = argusFont(12))
  }
}
