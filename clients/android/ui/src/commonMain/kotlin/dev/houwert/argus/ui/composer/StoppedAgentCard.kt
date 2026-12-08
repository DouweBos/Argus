package dev.houwert.argus.ui.composer

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.agents.AgentStopNotice
import dev.houwert.argus.kit.protocol.generated.AgentStopReason
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

/**
 * Above the composer of an agent that stopped on its own: why, and one click to bring it back on
 * the same tab, or to start a new agent in its place when its conversation never started.
 */
@Composable
fun StoppedAgentCard(composer: ComposerModel, notice: AgentStopNotice, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val action by composer.stopAction.collectAsState()
  val error by composer.stopError.collectAsState()
  val shape = RoundedCornerShape(ArgusMetrics.radiusSmall)
  Column(
    modifier.fillMaxWidth().clip(shape).background(Tone.Warning.soft(theme))
      .border(1.dp, theme.warning.copy(alpha = 0.35f), shape).padding(12.dp),
    verticalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
      val icon = if (notice.reason == AgentStopReason.diskFull) Icon.drive else Icon.warning
      Icon(icon, null, Modifier.padding(top = 1.dp).size(16.dp), tint = theme.warning)
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(notice.title, color = theme.text, style = argusFont(13, FontWeight.SemiBold))
        notice.detail?.let { Text(it, color = theme.textSecondary, style = argusFont(12)) }
      }
    }
    if (composer.host.hasControl) {
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (notice.canResume) {
          val resuming = action == StopAction.Resume
          Btn(
            if (resuming) "Resuming" else "Resume", small = true, hugs = true, icon = Icon.play,
            busy = resuming, enabled = action == null,
          ) { composer.resume() }
        } else {
          val starting = action == StopAction.StartNew
          Btn(
            if (starting) "Starting" else "Start New Agent", small = true, hugs = true, icon = Icon.plus,
            busy = starting, enabled = action == null,
          ) { composer.startNewAgent() }
        }
      }
    }
    error?.let { Text(it, color = theme.error, style = argusFont(12)) }
  }
}
