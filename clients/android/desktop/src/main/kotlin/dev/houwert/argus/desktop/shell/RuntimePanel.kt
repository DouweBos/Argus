package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import dev.houwert.argus.ui.platform.pointingHand
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.artifacts
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.util.ArtifactLink
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.EmptyState
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.transcript.ArtifactSheet

/** The right panel: the open tabs of the session on screen over the one in front. */
@Composable
fun RuntimePanel(model: DesktopModel, route: ArgusRoute, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val states by model.panels.states.collectAsState()
  val session = route.sessionId
  val state = states[PanelModel.key(session)] ?: PanelState()
  // A kind no longer offered here (its owner unregistered it) drops out of the strip.
  val tabs = state.refs.filter { ref -> model.slots.runtimeTab(ref.tab)?.available?.invoke(route) == true }
  val selected = tabs.firstOrNull { it.key == state.selected } ?: tabs.firstOrNull()
  val artifacts = sessionArtifacts(model, session)
  var shownArtifact by remember { mutableStateOf<ArtifactLink?>(null) }
  val showArtifact = { link: ArtifactLink, via: String ->
    shownArtifact = link
    DesktopTelemetry.capture(DesktopTelemetryEvent.ArtifactOpened(via))
  }
  Column(modifier.background(theme.bg)) {
    Row(
      Modifier.fillMaxWidth().height(38.dp).padding(horizontal = 6.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
      Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for (ref in tabs) {
          val kind = model.slots.runtimeTab(ref.tab) ?: continue
          val scope = scopeFor(model, route, ref)
          PanelTabChip(kind.instanceTitle(scope), kind.icon, ref == selected, onSelect = { model.panels.select(session, ref) }, onClose = scope.close)
        }
      }
      AddTabMenu(model, route, artifacts, showArtifact)
      FlatIconButton(ArgusIcon.sidePanel, "Hide Side Panel", size = 26.dp) { model.togglePanel() }
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(theme.border))
    Box(Modifier.weight(1f).fillMaxWidth()) {
      val ref = selected
      val kind = ref?.let { model.slots.runtimeTab(it.tab) }
      if (ref == null || kind == null) {
        EmptyState(
          ArgusIcon.sidePanel, "Nothing open", body = "Open a terminal, the browser or a device from the + menu.",
          actions = if (artifacts.isEmpty()) null else ({
            // The rest are in the + menu.
            for (link in artifacts.take(EMPTY_ARTIFACT_LIMIT)) {
              Btn(link.title, Modifier.widthIn(max = 240.dp), tone = ButtonTone.Ghost, small = true, icon = ArgusIcon.artifact, hugs = true) { showArtifact(link, "empty_state") }
            }
          }),
        )
      } else {
        key(session, ref.key) { kind.content(scopeFor(model, route, ref)) }
      }
    }
  }
  shownArtifact?.let { ArtifactSheet(it) { shownArtifact = null } }
}

private const val EMPTY_ARTIFACT_LIMIT = 5

/** Every Artifact the session's agents published or opened, newest first, as far as their transcripts are loaded. */
@Composable
private fun sessionArtifacts(model: DesktopModel, session: String?): List<ArtifactLink> {
  val host = model.host
  val agents by host.agentsByRepo.collectAsState()
  val messages by host.messagesByAgent.collectAsState()
  return remember(session, agents, messages) {
    val repoRoot = session?.let(host::repoRoot) ?: return@remember emptyList()
    host.artifacts(session, repoRoot)
  }
}

private fun scopeFor(model: DesktopModel, route: ArgusRoute, ref: PanelTabRef) =
  RuntimeTabScope(
    model, route, route.sessionId, ref.arg,
    close = { model.panels.close(route.sessionId, ref) },
    adopt = { arg -> model.panels.replace(route.sessionId, ref, PanelTabRef(ref.tab, arg)) },
  )

@Composable
private fun AddTabMenu(model: DesktopModel, route: ArgusRoute, artifacts: List<ArtifactLink>, showArtifact: (ArtifactLink, String) -> Unit) {
  val theme = ArgusTheme.colors
  var open by remember { mutableStateOf(false) }
  // The artifact list takes the menu's place, as the composer's submenus do.
  var listingArtifacts by remember { mutableStateOf(false) }
  Box {
    FlatIconButton(ArgusIcon.plus, "Open Tab", size = 26.dp) {
      listingArtifacts = false
      open = true
    }
    DropdownMenu(open, { open = false }) {
      if (listingArtifacts) {
        DropdownMenuItem(
          { Text("Artifacts", color = theme.textSecondary) },
          { listingArtifacts = false },
          modifier = Modifier.pointingHand(),
          leadingIcon = { Icon(ArgusIcon.chevronLeft, "Back") },
        )
        HorizontalDivider(color = theme.border)
        for (link in artifacts) {
          DropdownMenuItem(
            { Text(link.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            {
              open = false
              showArtifact(link, "menu")
            },
            modifier = Modifier.pointingHand().widthIn(max = 320.dp),
            leadingIcon = { Icon(ArgusIcon.artifact, null) },
          )
        }
        return@DropdownMenu
      }
      for (kind in model.slots.runtimeTabs(route)) {
        DropdownMenuItem(
          { Text(kind.title) },
          {
            open = false
            // A kind that comes several at a time starts a fresh instance; the owner names it.
            model.openTab(PanelTabRef(kind.id, if (kind.multiple) PanelTabRef.FRESH + System.currentTimeMillis() else null))
          },
          modifier = Modifier.pointingHand(),
          leadingIcon = { Icon(kind.icon, null) },
        )
      }
      if (artifacts.isNotEmpty()) {
        HorizontalDivider(color = theme.border)
        DropdownMenuItem(
          { Text("Artifacts") },
          { listingArtifacts = true },
          modifier = Modifier.pointingHand(),
          leadingIcon = { Icon(ArgusIcon.artifact, null) },
          trailingIcon = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("${artifacts.size}", color = theme.textMuted, style = argusFont(12))
              Icon(ArgusIcon.chevronRight, null, Modifier.size(14.dp))
            }
          },
        )
      }
    }
  }
}

@Composable
private fun PanelTabChip(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector, selected: Boolean, onSelect: () -> Unit, onClose: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(6.dp)
  Row(
    Modifier.argusClickable(interaction, shape = shape, label = title, onClick = onSelect)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent, shape)
      .padding(start = 8.dp, end = 2.dp, top = 3.dp, bottom = 3.dp)
      .widthIn(max = 200.dp),
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(icon, null, Modifier.size(14.dp), tint = if (selected) theme.text else theme.textSecondary)
    Text(title, color = if (selected) theme.text else theme.textSecondary, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
    FlatIconButton(ArgusIcon.close, "Close $title", size = 20.dp, onClick = onClose)
  }
}
