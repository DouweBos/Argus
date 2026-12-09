package dev.houwert.argus.ui.runnerupdates

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.runnerupdates.RunnerUpdatesModel
import dev.houwert.argus.core.runnerupdates.dismissRunnerUpdate
import dev.houwert.argus.core.runnerupdates.updateRunner
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.RunnerUpdate
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateStatus
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.IconBtn
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.icons.RunnerIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The host's agent updates as a card; nothing while there are none. Actions need control. */
@Composable
fun RunnerUpdatesBanner(host: HostStore, hasControl: Boolean, modifier: Modifier = Modifier) {
  val state by host.runnerUpdates.collectAsState()
  val updates = state?.updates.orEmpty()
  if (updates.isEmpty()) return
  val scope = rememberCoroutineScope()
  RunnerUpdatesCard(
    updates, modifier, hasControl,
    onUpdate = { id -> scope.launch { host.updateRunner(id) } },
    onDismiss = { id -> scope.launch { host.dismissRunnerUpdate(id) } },
    onUpdateAll = { scope.launch { for (row in RunnerUpdatesModel.updatable(updates)) host.updateRunner(row.runnerId) } },
  )
}

/** The card's look, apart from the host. `onDismiss(null)` dismisses every row. */
@Composable
fun RunnerUpdatesCard(
  updates: List<RunnerUpdate>,
  modifier: Modifier = Modifier,
  hasControl: Boolean = true,
  onUpdate: (String) -> Unit = {},
  onDismiss: (String?) -> Unit = {},
  onUpdateAll: () -> Unit = {},
) {
  val theme = ArgusTheme.colors
  var expanded by remember { mutableStateOf(true) }
  var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
  val ticking = updates.any { it.status == RunnerUpdateStatus.updating && it.startedAt != null }
  if (ticking) {
    LaunchedEffect(Unit) {
      while (true) {
        now = System.currentTimeMillis()
        delay(1_000)
      }
    }
  }
  val updatable = RunnerUpdatesModel.updatable(updates)
  Card(modifier) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        RunnerMarks(updates)
        Text(
          RunnerUpdatesModel.title(updates), Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.SemiBold),
          maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        if (hasControl) IconBtn(ArgusIcon.close, "Dismiss all", Modifier.size(28.dp), size = 13.dp) { onDismiss(null) }
      }
      Text("Newer versions bring bug fixes, new models and features.", color = theme.textSecondary, style = argusFont(12))
    }
    if (expanded) {
      for (update in updates) RunnerUpdateRow(update, now, hasControl, onUpdate, onDismiss)
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
      Btn(if (expanded) "Show less" else "Show more", tone = ButtonTone.Ghost, small = true, hugs = true) { expanded = !expanded }
      Spacer(Modifier.weight(1f))
      if (hasControl && updatable.size > 1) Btn("Update all", small = true, hugs = true, onClick = onUpdateAll)
    }
  }
}

@Composable
private fun RunnerUpdateRow(update: RunnerUpdate, now: Long, hasControl: Boolean, onUpdate: (String) -> Unit, onDismiss: (String?) -> Unit) {
  val theme = ArgusTheme.colors
  val updating = update.status == RunnerUpdateStatus.updating
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
      RunnerMark(update)
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(update.displayName, color = theme.text, style = argusFont(13, FontWeight.Medium), maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(versions(update), style = argusFont(12, mono = true), maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
      if (hasControl) {
        when (update.status) {
          RunnerUpdateStatus.updating -> Btn("Updating", tone = ButtonTone.Secondary, small = true, hugs = true, busy = true, enabled = false) {}
          RunnerUpdateStatus.failed -> Btn("Try again", tone = ButtonTone.Secondary, small = true, hugs = true) { onUpdate(update.runnerId) }
          RunnerUpdateStatus.available -> Btn("Update", tone = ButtonTone.Secondary, small = true, hugs = true) { onUpdate(update.runnerId) }
          else -> Unit
        }
        if (!updating) IconBtn(ArgusIcon.close, "Dismiss ${update.displayName}", Modifier.size(28.dp), size = 12.dp) { onDismiss(update.runnerId) }
      }
    }
    if (updating) {
      LinearProgressIndicator(
        progress = { RunnerUpdatesModel.progress(update) }, Modifier.fillMaxWidth(),
        color = theme.accent, trackColor = theme.bgTertiary, drawStopIndicator = {},
      )
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(update.stepLabel.orEmpty(), Modifier.weight(1f), color = theme.textSecondary, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
        RunnerUpdatesModel.elapsed(update.startedAt, now)?.let { Text(it, color = theme.textMuted, style = argusFont(12)) }
      }
    }
    if (update.status == RunnerUpdateStatus.updated) {
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(ArgusIcon.check, null, Modifier.size(13.dp), tint = theme.success)
        Text("Updated to ${RunnerUpdatesModel.version(update.latestVersion)}", color = theme.success, style = argusFont(12))
      }
    }
    if (update.status == RunnerUpdateStatus.failed) {
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(ArgusIcon.warning, null, Modifier.size(13.dp).padding(top = 1.dp), tint = theme.error)
        Text(update.error ?: "The update failed.", color = theme.error, style = argusFont(12))
      }
    }
    RunnerUpdatesModel.runningWarning(update)?.let { warning ->
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(ArgusIcon.warning, null, Modifier.size(13.dp).padding(top = 1.dp), tint = theme.warning)
        Text(warning, color = theme.textSecondary, style = argusFont(12))
      }
    }
  }
}

@Composable
private fun versions(update: RunnerUpdate) = buildAnnotatedString {
  val theme = ArgusTheme.colors
  withStyle(SpanStyle(color = theme.textMuted)) { append(RunnerUpdatesModel.version(update.installedVersion)) }
  withStyle(SpanStyle(color = theme.textMuted)) { append(" → ") }
  withStyle(SpanStyle(color = theme.text, fontWeight = FontWeight.SemiBold)) { append(RunnerUpdatesModel.version(update.latestVersion)) }
}

@Composable
private fun RunnerMark(update: RunnerUpdate, size: Int = 26) {
  val theme = ArgusTheme.colors
  Box(
    Modifier.size(size.dp).clip(CircleShape).background(theme.bgTertiary).border(1.5.dp, theme.bgSecondary, CircleShape),
    contentAlignment = Alignment.Center,
  ) {
    RunnerIcon(update.icon, size = (size * 0.55f).dp, tint = theme.text)
  }
}

/** Up to three marks, overlapping, for the header. */
@Composable
private fun RunnerMarks(updates: List<RunnerUpdate>) {
  val shown = updates.distinctBy { it.runnerId }.take(3)
  val overlap = 8
  Box(Modifier.width((22 + (shown.size - 1).coerceAtLeast(0) * (22 - overlap)).dp)) {
    shown.forEachIndexed { index, update ->
      Box(Modifier.offset(x = (index * (22 - overlap)).dp)) { RunnerMark(update, size = 22) }
    }
  }
}
