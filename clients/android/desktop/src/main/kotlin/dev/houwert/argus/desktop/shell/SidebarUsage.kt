package dev.houwert.argus.desktop.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.usage.UsageTab
import dev.houwert.argus.core.usage.loadUsageLimits
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.generated.ClaudeAccountLimits
import dev.houwert.argus.kit.protocol.generated.ClaudeAccountLimitsStatus
import dev.houwert.argus.kit.protocol.generated.ClaudeUsageLimits
import dev.houwert.argus.kit.protocol.generated.UsageLimitWindowKind
import dev.houwert.argus.kit.storage.Preferences
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.LiveRefresh
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import dev.houwert.argus.ui.usage.UsageMeterLine
import dev.houwert.argus.ui.usage.rememberNow
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Whether each account's current session limit stays pinned above the sidebar's foot, kept across launches. */
class UsagePin(private val preferences: Preferences?) {
  private val _pinned = MutableStateFlow(preferences?.bool(KEY) ?: false)
  val pinned: StateFlow<Boolean> = _pinned.asStateFlow()

  /** Pins or unpins the card, counted once per change. */
  fun set(pinned: Boolean) {
    if (_pinned.value == pinned) return
    _pinned.value = pinned
    preferences?.set(pinned, KEY)
    DesktopTelemetry.capture(DesktopTelemetryEvent.SidebarUsageUsed(if (pinned) "pin" else "unpin"))
  }

  companion object {
    const val KEY = "argus.sidebar.pinUsage"
  }
}

/** Each Claude account's current session limit, above the sidebar's foot, with an unlabelled pace tick on each bar. Clicking it opens Usage. */
@Composable
fun SidebarPinnedUsage(model: DesktopModel) {
  val theme = ArgusTheme.colors
  val limits by model.host.usageLimits.collectAsState()
  val error by model.host.usageLimitsError.collectAsState()
  val connection by model.host.connection.collectAsState()
  // The host pushes each account's fresh numbers once loaded; the poll catches a reconnect.
  LiveRefresh(connection == Transport.State.Ready, 1.minutes) { model.host.loadUsageLimits() }
  val interaction = rememberInteraction()
  val shape = RoundedCornerShape(8.dp)
  ContextMenuBox(
    Modifier.padding(horizontal = 8.dp).padding(top = 4.dp),
    menu = { dismiss ->
      DropdownMenuItem({ Text("Unpin from Sidebar") }, { dismiss(); model.usagePin.set(false) }, modifier = Modifier.pointingHand())
    },
  ) {
    Column(
      Modifier.fillMaxWidth()
        .argusClickable(interaction, shape = shape, label = "Open Usage") {
          val usage = ArgusRoute.Usage(UsageTab.Limits)
          if (model.history.current.value != usage) DesktopTelemetry.capture(DesktopTelemetryEvent.SidebarUsageUsed("open"))
          model.navigate(usage)
        }
        .background(if (interaction.hovered) theme.bgHover else Color.Transparent, shape)
        .padding(10.dp),
      verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      Text("Current session", color = theme.textMuted, style = argusFont(11, FontWeight.SemiBold))
      UsageSessionLimits(limits, error)
    }
  }
}

/** One meter per account: its session window, or why there isn't one. */
@Composable
private fun UsageSessionLimits(limits: ClaudeUsageLimits?, error: String?) {
  val theme = ArgusTheme.colors
  when {
    limits != null && limits.accounts.isNotEmpty() -> {
      val now by rememberNow()
      Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        for (account in limits.accounts) AccountSession(account, now)
      }
    }
    limits != null -> Note("No Claude accounts")
    error != null -> Note(error, theme.error)
    else -> Note("Checking plan limits")
  }
}

@Composable
private fun AccountSession(account: ClaudeAccountLimits, now: Long) {
  val theme = ArgusTheme.colors
  Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
      Text(
        account.label, Modifier.weight(1f, fill = false), color = theme.textSecondary, style = argusFont(11, FontWeight.Medium),
        maxLines = 1, overflow = TextOverflow.MiddleEllipsis,
      )
      account.subscriptionType?.takeIf { it.isNotEmpty() }?.let { Badge(it.replaceFirstChar(Char::uppercaseChar)) }
    }
    val session = account.windows.firstOrNull { it.kind == UsageLimitWindowKind.session }
    when {
      account.status == ClaudeAccountLimitsStatus.failed -> Note("Couldn't read this account's limits", theme.error)
      session != null -> UsageMeterLine(session, now, showsPace = true)
      else -> Note("No session limit")
    }
  }
}

@Composable
private fun Note(text: String, color: Color = ArgusTheme.colors.textMuted) {
  Text(text, color = color, style = argusFont(11))
}
