package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.padding
import dev.houwert.argus.core.settings.DiskUsageModel
import dev.houwert.argus.core.settings.WorktreeCleanupModel
import dev.houwert.argus.kit.protocol.generated.DiskCategory
import dev.houwert.argus.kit.protocol.generated.DiskCategoryUsage
import dev.houwert.argus.kit.protocol.generated.DiskCleanupPolicy
import dev.houwert.argus.kit.protocol.generated.DiskItem
import dev.houwert.argus.kit.protocol.generated.DiskReclaim
import dev.houwert.argus.kit.protocol.generated.DiskReclaimTrigger
import dev.houwert.argus.kit.protocol.generated.DiskUsage
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupEntry
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupGuard
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupPolicy
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupPreview
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupReason
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupSweep
import dev.houwert.argus.kit.protocol.generated.WorktreeCleanupSweepTrigger
import dev.houwert.argus.ui.components.AlertCategoriesGroup
import dev.houwert.argus.ui.components.AccountAvatar
import dev.houwert.argus.ui.components.TopBarScreen
import dev.houwert.argus.ui.settings.DiskSettings
import dev.houwert.argus.ui.settings.WorktreeCleanupSettings
import dev.houwert.argus.ui.components.ColorSchemeCards
import dev.houwert.argus.ui.components.ColorThemeCards
import dev.houwert.argus.ui.components.GrantLabel
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsGroupTitle
import dev.houwert.argus.ui.components.SettingsHeaderButton
import dev.houwert.argus.ui.components.SettingsItem
import dev.houwert.argus.ui.components.SettingsLinkRow
import dev.houwert.argus.ui.components.SettingsNavItem
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.SettingsToggleRow
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.ColorTheme
import dev.houwert.argus.ui.theme.ThemePreference
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

@Composable
internal fun SettingsGalleryPage() {
  val theme = ArgusTheme.colors
  var wrap by remember { mutableStateOf(true) }
  var notify by remember { mutableStateOf(false) }
  var scheme by remember { mutableStateOf(ThemePreference.System) }
  var preset by remember { mutableStateOf(ColorTheme.Grove) }
  SettingsGroup(footer = "Change what this device may do under Settings → Remote in Argus on the computer.") {
    SettingsRow("Status") {
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        StatusDot(Tone.Success)
        Text("Connected", color = theme.success, style = argusFont(13))
      }
    }
    SettingsRow("Access") { Text(GrantLabel.text(listOf("monitor", "control")), color = theme.textSecondary, style = argusFont(13)) }
    SettingsLinkRow("Computer details", icon = Icon.desktop, value = "Studio") {}
  }
  SettingsGroup(title = "New sessions", footer = "Both can be overridden per session.", accessory = { SettingsHeaderButton("Add App", icon = Icon.plus) {} }) {
    SettingsRow("Default model", description = "Pre-selected in the launcher.") { Text("Opus", color = theme.textSecondary, style = argusFont(15)) }
    SettingsToggleRow("Wrap lines", wrap, { wrap = it }, description = "Soft-wrap long lines in the code view.")
    SettingsToggleRow("Notify when done", notify, { notify = it })
    SettingsRow("Worktree location", description = "Where new worktrees are created.", stacked = true) {
      MutedText("~/.argus/worktrees/Argus-argus-worktrees")
    }
    SettingsItem { MutedText("No custom apps yet.") }
  }
  // The common split: the Mac gets everything, this phone only what waits on you.
  var alertNeedsYou by remember { mutableStateOf(true) }
  var alertFinished by remember { mutableStateOf(false) }
  var alertTeammate by remember { mutableStateOf(true) }
  AlertCategoriesGroup(
    alertNeedsYou, alertFinished, { alertNeedsYou = it }, { alertFinished = it },
    alertTeammate, { alertTeammate = it },
  )
  Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    SettingsGroupTitle("Appearance")
    ColorSchemeCards(scheme, preset, { scheme = it })
    ColorThemeCards(preset, { preset = it })
  }
  Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
    SettingsGroupTitle("Navigation")
    SettingsNavItem("General", Icon.gear, selected = true) {}
    SettingsNavItem("Agents", Icon.agents, selected = false) {}
    SettingsNavItem("Notifications", Icon.notifications, selected = false) {}
  }
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
    AccountAvatar("DB")
    AccountAvatar(null, size = 32.dp)
    AccountAvatar("A", size = 24.dp)
    // A picture, and a cleartext one that is never fetched and keeps its initials.
    AccountAvatar("GH", imageUrl = "https://avatars.githubusercontent.com/u/9919?v=4")
    AccountAvatar("NF", imageUrl = "http://example.com/a.png", size = 32.dp)
  }
  Story("Top bar") {
    Box(Modifier.fillMaxWidth().height(120.dp)) {
      TopBarScreen("Computer details", onBack = {}, actions = { SettingsHeaderButton("Edit", icon = Icon.pencil) {} }) {
        MutedText("Screen content", Modifier.padding(16.dp))
      }
    }
  }
  Story("Worktree cleanup") {
    val model = remember { WorktreeCleanupModel { null }.also { it.fill(GalleryWorktrees.preview()) } }
    WorktreeCleanupSettings(model)
  }
  Story("Disk") {
    val model = remember { DiskUsageModel { null }.also { it.fill(GalleryDisk.usage()) } }
    DiskSettings(model)
  }
  Story("Disk, nothing to reclaim") {
    val model = remember { DiskUsageModel { null }.also { it.fill(GalleryDisk.empty()) } }
    DiskSettings(model, canEdit = false)
  }
  RunnerRegistryStories()
  Box(Modifier.height(24.dp))
}

/** A dry run with a dozen-ish worktrees: some going, some kept by a guard. */
internal object GalleryWorktrees {
  private const val DAY = 86_400_000.0

  fun preview(now: Double = System.currentTimeMillis().toDouble()): WorktreeCleanupPreview {
    fun entry(branch: String, project: String, reason: WorktreeCleanupReason, days: Int, gb: Double, blocked: WorktreeCleanupGuard? = null) =
      WorktreeCleanupEntry(
        "s-$branch", "/repo/$project", project, branch, null, gb * 1e9, now - days * DAY,
        if (reason == WorktreeCleanupReason.landed) now - days * DAY else null, reason, blocked,
      )
    return WorktreeCleanupPreview(
      WorktreeCleanupPolicy(enabled = true, landedDays = 7, idleDays = 30, maxGb = 100.0),
      listOf(
        entry("fix-toolbar", "Argus", WorktreeCleanupReason.landed, 9, 1.4),
        entry("usage-bars", "Argus", WorktreeCleanupReason.landed, 12, 0.8),
        entry("old-spike", "Peacock", WorktreeCleanupReason.idle, 41, 2.2),
        entry("android-devices", "Argus", WorktreeCleanupReason.idle, 33, 3.1, WorktreeCleanupGuard.uncommitted),
        entry("release-notes", "Website", WorktreeCleanupReason.landed, 8, 0.3, WorktreeCleanupGuard.agentRunning),
      ),
      totalBytes = 48e9,
      lastSweep = WorktreeCleanupSweep(now - 2 * DAY, WorktreeCleanupSweepTrigger.scheduled, emptyList(), 4.2e9, 0),
    )
  }
}

/** A busy computer's leftovers: warm folders, stale build data, orphaned simulators, a last reclaim. */
internal object GalleryDisk {
  private const val DAY = 86_400_000.0
  private const val GB = 1e9

  private fun category(category: DiskCategory, vararg items: DiskItem) =
    DiskCategoryUsage(category, items.size.toLong(), items.sumOf { it.bytes ?: 0.0 }, items.toList())

  private fun item(category: DiskCategory, name: String, project: String?, gb: Double?) =
    DiskItem(category, name, project, "/Users/me/.argus/$name", gb?.times(GB))

  fun usage(now: Double = System.currentTimeMillis().toDouble()): DiskUsage {
    val categories = listOf(
      category(
        DiskCategory.freeSlots,
        item(DiskCategory.freeSlots, "slot-01", "Storefront", 6.4),
        item(DiskCategory.freeSlots, "slot-02", "Storefront", 5.9),
        item(DiskCategory.freeSlots, "slot-01", "Mobile", 4.1),
        item(DiskCategory.freeSlots, "slot-01", "Argus", 2.8),
      ),
      category(
        DiskCategory.derivedData,
        item(DiskCategory.derivedData, "Mobile-feat-push-onboarding", "Mobile", 3.6),
        item(DiskCategory.derivedData, "Mobile-spike-offline-cache", "Mobile", 2.2),
        item(DiskCategory.derivedData, "Argus-fix-toolbar", "Argus", 1.1),
      ),
      category(
        DiskCategory.simulators,
        item(DiskCategory.simulators, "iPhone 17 Pro (Weather)", "Weather", 1.8),
        item(DiskCategory.simulators, "iPad Air (Weather)", "Weather", 1.2),
      ),
      category(
        DiskCategory.leftovers,
        item(DiskCategory.leftovers, "Storefront-fix-safari-scroll.removing", "Storefront", 0.9),
        item(DiskCategory.leftovers, "claude-tmp-41ab", null, 0.04),
        item(DiskCategory.leftovers, "claude-tmp-9e12", null, null),
      ),
      category(
        DiskCategory.disposable,
        item(DiskCategory.disposable, "apps/web/.next", "Storefront", 1.6),
        item(DiskCategory.disposable, "android/app/build", "Mobile", 0.7),
        item(DiskCategory.disposable, "dist", "Docs", 0.2),
        item(DiskCategory.disposable, "coverage", "Docs", 0.05),
        item(DiskCategory.disposable, "storybook-static", "Peacock", 0.3),
        item(DiskCategory.disposable, "packages/ui/dist", "Peacock", 0.1),
      ),
    )
    return DiskUsage(
      scannedAt = now - 60_000,
      categories = categories,
      reclaimableBytes = categories.sumOf { it.bytes },
      policy = DiskCleanupPolicy(enabled = true, poolMaxFree = 4, poolIdleDays = 14, autoPauseIdleDays = 7),
      lastReclaim = DiskReclaim(now - 0.2 * DAY, DiskReclaimTrigger.scheduled, 7.3 * GB, 9, 1),
    )
  }

  fun empty(now: Double = System.currentTimeMillis().toDouble()) = DiskUsage(
    scannedAt = now - 60_000,
    categories = DiskCategory.entries.map { DiskCategoryUsage(it, 0, 0.0, emptyList()) },
    reclaimableBytes = 0.0,
    policy = DiskCleanupPolicy(enabled = false, poolMaxFree = 0, poolIdleDays = 0, autoPauseIdleDays = 0),
    lastReclaim = DiskReclaim(now - 3 * DAY, DiskReclaimTrigger.manual, 12.4 * GB, 14, 0),
  )
}
