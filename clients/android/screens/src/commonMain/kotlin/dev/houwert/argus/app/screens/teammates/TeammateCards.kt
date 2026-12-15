package dev.houwert.argus.app.screens.teammates

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.app.screens.automations.rememberHostAccess
import dev.houwert.argus.app.screens.home.PressableRow
import dev.houwert.argus.core.routing.TeammatePage
import dev.houwert.argus.core.teammates.TeammatesOverview
import dev.houwert.argus.kit.protocol.generated.RemoteAutomation
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.teammates.TeammateCard
import dev.houwert.argus.ui.teammates.teammatePageIcon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import kotlinx.coroutines.launch

/** One row of the grid, its cards as tall as the tallest; empty slots keep the columns lined up. */
@Composable
internal fun TeammateCardRow(
  row: List<TeammateSummary>,
  columns: Int,
  automations: List<RemoteAutomation>,
  modifier: Modifier,
  gap: Dp,
) {
  Row(modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(gap)) {
    for (summary in row) TeammateGridCard(summary, automations, Modifier.weight(1f).fillMaxHeight())
    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
  }
}

/** A card that opens the conversation, with the teammate's menu on right-click or long press. */
@Composable
private fun TeammateGridCard(summary: TeammateSummary, automations: List<RemoteAutomation>, modifier: Modifier) {
  val router = LocalRouter.current
  val store = LocalAppStore.current.teammates
  val access = rememberHostAccess()
  val scope = rememberCoroutineScope()
  val teammate = summary.teammate
  val interaction = remember { MutableInteractionSource() }
  val hovered = interaction.collectIsHoveredAsState().value
  val footer = remember(summary, automations) { TeammatesOverview.footer(summary, automations) }
  Box(modifier.clip(RoundedCornerShape(ArgusMetrics.radius))) {
    PressableRow(
      "Open ${teammate.name}",
      Modifier.fillMaxHeight(),
      interactionSource = interaction,
      onClick = { router.push(Route.Teammate(teammate.id, teammate.name)) },
      menu = { dismiss ->
        val open = { route: Route -> dismiss(); router.push(route) }
        MenuLink("Open Conversation", Icon.chat) { open(Route.Teammate(teammate.id, teammate.name)) }
        MenuLink("Profile", teammatePageIcon(TeammatePage.Profile)) {
          open(Route.TeammateSection(teammate.id, teammate.name, TeammatePage.Profile.segment.orEmpty()))
        }
        MenuLink("Duties", teammatePageIcon(TeammatePage.Duties)) { open(Route.TeammateDuties(teammate.id, teammate.name)) }
        MenuLink("Memory", teammatePageIcon(TeammatePage.Memory)) { open(Route.TeammateMemory(teammate.id, teammate.name)) }
        // Paused stops its duties and surfaces; talking to it directly still works.
        if (access.hasControl) {
          DropdownMenuItem(
            { Text(if (teammate.enabled) "Pause" else "Resume") },
            { dismiss(); scope.launch { store.setEnabled(teammate.id, !teammate.enabled) } },
            enabled = access.ready, leadingIcon = { Icon(if (teammate.enabled) Icon.stop else Icon.play, null) },
          )
        }
      },
    ) { TeammateCard(summary, footer, Modifier.fillMaxHeight(), hovered = hovered) }
  }
}

@Composable
private fun MenuLink(label: String, icon: ImageVector, onClick: () -> Unit) =
  DropdownMenuItem({ Text(label) }, onClick, leadingIcon = { Icon(icon, null) })

/** Where the grid would be when there are background automations but no teammates yet. */
@Composable
internal fun FirstTeammatePrompt(hasControl: Boolean, modifier: Modifier, onNew: () -> Unit) {
  Card(modifier) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
      Icon(Icon.person, null, Modifier.size(28.dp), tint = ArgusTheme.colors.textSecondary)
      Column(Modifier.weight(1f)) {
        Text("Add your first teammate", color = ArgusTheme.colors.text, style = ArgusTheme.typography.headline)
        MutedText("A named agent you can talk to, with its own memory and duties.")
      }
    }
    if (hasControl) Btn("New Teammate", small = true, hugs = true, icon = Icon.plus, onClick = onNew)
  }
}
