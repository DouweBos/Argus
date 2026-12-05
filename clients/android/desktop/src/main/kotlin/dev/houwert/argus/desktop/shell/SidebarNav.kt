package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.usage.UsageTab
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** A screen outside a session, as the Mac's sidebar lists it: its icon, and the routes that light it up. */
class SidebarDestination(val title: String, val icon: ImageVector, val route: ArgusRoute, val isOn: (ArgusRoute) -> Boolean) {
  companion object {
    /** The everyday screens, under the search. */
    val primary = listOf(
      SidebarDestination("Home", ArgusIcon.home, ArgusRoute.Home) { it == ArgusRoute.Home },
      SidebarDestination("Inbox", ArgusIcon.inbox, ArgusRoute.Inbox()) { it.isInbox || it is ArgusRoute.Proposal },
      SidebarDestination("Agents", ArgusIcon.agents, ArgusRoute.Agents) { it == ArgusRoute.Agents },
      SidebarDestination("Devices", ArgusIcon.devices, ArgusRoute.Devices) { it.isDevices },
      SidebarDestination("Runtimes", ArgusIcon.runtimes, ArgusRoute.Runtimes) { it == ArgusRoute.Runtimes },
      // Background automations live under Teammates, so their screens light it up too.
      SidebarDestination("Teammates", ArgusIcon.teammates, ArgusRoute.Teammates) {
        it == ArgusRoute.Teammates || it == ArgusRoute.TeammateGallery || it == ArgusRoute.DescribeTeammate || it is ArgusRoute.Teammate ||
          it == ArgusRoute.Automations || it is ArgusRoute.Automation || it is ArgusRoute.AutomationSettings || it is ArgusRoute.QuickRun ||
          it == ArgusRoute.DescribeAutomation || it == ArgusRoute.UpcomingRuns
      },
    )

    /** The occasional ones, as icons along the foot. */
    val footer = listOf(
      SidebarDestination("Pull Requests", ArgusIcon.pullRequests, ArgusRoute.PullRequests) { it == ArgusRoute.PullRequests || it.pullRequestDetail != null },
      SidebarDestination("Issues", ArgusIcon.issues, ArgusRoute.Issues()) { it is ArgusRoute.Issues },
      SidebarDestination("Blueprints", ArgusIcon.blueprint, ArgusRoute.Blueprints) { it.isBlueprints },
      SidebarDestination("Skills", ArgusIcon.skills, ArgusRoute.Skills) { it == ArgusRoute.Skills || it is ArgusRoute.InstallSkill },
      SidebarDestination("Usage", ArgusIcon.usage, ArgusRoute.Usage(UsageTab.Limits)) {
        it is ArgusRoute.Usage || it is ArgusRoute.UsageModel || it == ArgusRoute.UsagePrices || it == ArgusRoute.UsageModels
      },
    )
  }
}

/** One quiet row of the sidebar: an icon, a title, a count. */
@Composable
fun SidebarNavRow(title: String, icon: ImageVector, selected: Boolean, count: Int = 0, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(6.dp)
  val fill = when {
    selected -> theme.selection
    interaction.hovered -> theme.bgHover
    else -> Color.Transparent
  }
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 8.dp).argusClickable(interaction, shape = shape, label = title, onClick = onClick)
      .background(fill, shape).padding(horizontal = 8.dp, vertical = 5.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(icon, null, Modifier.size(15.dp), tint = if (selected) theme.text else theme.textSecondary)
    Text(title, Modifier.weight(1f), color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
    if (count > 0) Text("$count", color = theme.textMuted, style = argusFont(12))
  }
}
