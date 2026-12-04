package dev.houwert.argus.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.settings.RunnerRegistryAction
import dev.houwert.argus.core.settings.RunnerRegistrySections
import dev.houwert.argus.core.settings.canRemove
import dev.houwert.argus.core.settings.metaLine
import dev.houwert.argus.core.settings.registryAction
import dev.houwert.argus.core.settings.versionLabel
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryAgent
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryStatus
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmChoice
import dev.houwert.argus.ui.components.ConfirmChoicesDialog
import dev.houwert.argus.ui.components.SettingsEmptyItem
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsLayout
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.icons.RunnerIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * The ACP Registry's agents, Added then Available, as setting groups. Buttons show only with
 * [canManage]; [busy] holds the ids whose request is still in flight.
 */
@Composable
fun ColumnScope.RunnerRegistryGroups(
  sections: RunnerRegistrySections,
  offline: Boolean,
  canManage: Boolean,
  searching: Boolean,
  busy: Set<String> = emptySet(),
  onAction: (RunnerRegistryAgent, RunnerRegistryAction) -> Unit = { _, _ -> },
) {
  if (sections.added.isNotEmpty()) {
    SettingsGroup(title = "Added") {
      sections.added.forEach { RunnerRegistryRow(it, canManage, it.id in busy, onAction) }
    }
  }
  if (sections.available.isNotEmpty() || sections.isEmpty) {
    SettingsGroup(title = "Available", footer = registryFooter(sections.builtInCount, offline)) {
      if (sections.isEmpty) {
        if (searching) SettingsEmptyItem("No matches", "No agent in the registry matches that search.")
        else SettingsEmptyItem("Nothing to add", "Every agent in the registry is already in Argus.")
      }
      sections.available.forEach { RunnerRegistryRow(it, canManage, it.id in busy, onAction) }
    }
  } else {
    registryFooter(sections.builtInCount, offline)?.let {
      Text(it, Modifier.padding(horizontal = 12.dp), color = ArgusTheme.colors.textMuted, style = argusFont(11))
    }
  }
}

private fun registryFooter(builtIn: Int, offline: Boolean): String? = listOfNotNull(
  when (builtIn) {
    0 -> null
    1 -> "1 agent is already built in to Argus."
    else -> "$builtIn agents are already built in to Argus."
  },
  if (offline) "Showing the saved list; the ACP Registry couldn't be reached." else null,
).joinToString(" ").ifEmpty { null }

@Composable
fun RunnerRegistryRow(
  agent: RunnerRegistryAgent,
  canManage: Boolean,
  busy: Boolean = false,
  onAction: (RunnerRegistryAgent, RunnerRegistryAction) -> Unit = { _, _ -> },
) {
  val theme = ArgusTheme.colors
  val action = agent.registryAction
  // Remove sits behind a long press when the row leads with another action, like Update.
  val menuRemoves = canManage && agent.canRemove && action != RunnerRegistryAction.Remove
  var menu by remember { mutableStateOf(false) }
  var confirmingRemove by remember { mutableStateOf(false) }
  val interaction = rememberInteraction()
  Box {
    Row(
      Modifier.fillMaxWidth()
        .then(
          if (menuRemoves) Modifier.argusClickable(interaction, label = "More actions", onLongClick = { menu = true }) { menu = true }
          else Modifier,
        )
        .padding(SettingsLayout.rowPadding),
      horizontalArrangement = Arrangement.spacedBy(12.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      RunnerIcon(agent.mark, size = 20.dp, tint = theme.textSecondary)
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Bottom) {
          Text(
            agent.name, Modifier.weight(1f, fill = false), color = theme.text, style = argusFont(15, FontWeight.SemiBold),
            maxLines = 1, overflow = TextOverflow.Ellipsis,
          )
          Text(agent.versionLabel, color = theme.textSecondary, style = argusFont(13), maxLines = 1)
        }
        if (agent.description.isNotBlank()) {
          Text(agent.description, color = theme.textSecondary, style = argusFont(13), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        val meta = agent.metaLine
        if (meta.isNotEmpty() || agent.unverified) {
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            if (meta.isNotEmpty()) Text(meta, color = theme.textMuted, style = argusFont(12))
            if (agent.unverified) Badge("Unverified", tone = Tone.Warning)
          }
        }
        agent.repository?.let { RepositoryLink(it) }
        if (agent.status == RunnerRegistryStatus.failed) {
          agent.error?.let { Text(it, color = theme.error, style = argusFont(12)) }
        }
      }
      RegistryTrailing(action, canManage, busy) {
        if (it == RunnerRegistryAction.Remove) confirmingRemove = true else onAction(agent, it)
      }
    }
    DropdownMenu(menu, { menu = false }, containerColor = theme.surface) {
      DropdownMenuItem(
        { Text("Remove", color = theme.error) }, { menu = false; confirmingRemove = true },
        leadingIcon = { Icon(Icon.trash, null, tint = theme.error) },
      )
    }
  }
  if (confirmingRemove) {
    ConfirmChoicesDialog(
      "Remove ${agent.name}?",
      listOf(ConfirmChoice("Remove", destructive = true) { onAction(agent, RunnerRegistryAction.Remove) }),
      onDismiss = { confirmingRemove = false },
      message = "Argus stops offering it as a runner. You can add it again from the registry.",
    )
  }
}

@Composable
private fun RepositoryLink(url: String) {
  val uri = LocalUriHandler.current
  val interaction = rememberInteraction()
  Text(
    "Repository",
    Modifier.argusClickable(interaction, label = "Open repository") { runCatching { uri.openUri(url) } },
    color = ArgusTheme.colors.accent, style = argusFont(13, FontWeight.Medium),
  )
}

@Composable
private fun RegistryTrailing(action: RunnerRegistryAction, canManage: Boolean, busy: Boolean, act: (RunnerRegistryAction) -> Unit) {
  val theme = ArgusTheme.colors
  when {
    busy || action == RunnerRegistryAction.Installing ->
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = theme.textSecondary)
        if (action == RunnerRegistryAction.Installing) Text("Installing", color = theme.textSecondary, style = argusFont(13))
      }
    action == RunnerRegistryAction.Unavailable -> Badge("Unavailable")
    !canManage -> Unit
    action == RunnerRegistryAction.Add -> Btn("Add", small = true, hugs = true, icon = Icon.plus) { act(action) }
    action == RunnerRegistryAction.Update -> Btn("Update", small = true, hugs = true) { act(action) }
    action == RunnerRegistryAction.Retry -> Btn("Retry", tone = ButtonTone.Secondary, small = true, hugs = true) { act(action) }
    action == RunnerRegistryAction.Remove -> Btn("Remove", tone = ButtonTone.Secondary, small = true, hugs = true) { act(action) }
  }
}
