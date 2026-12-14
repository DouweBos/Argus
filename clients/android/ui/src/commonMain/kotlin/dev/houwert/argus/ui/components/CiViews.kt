package dev.houwert.argus.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.Ci
import dev.houwert.argus.core.ci.isActive
import dev.houwert.argus.core.ci.label
import dev.houwert.argus.kit.protocol.generated.CiAnnotation
import dev.houwert.argus.kit.protocol.generated.CiAnnotationLevel
import dev.houwert.argus.kit.protocol.generated.CiArtifact
import dev.houwert.argus.kit.protocol.generated.CiJob
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.protocol.generated.CiStep
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont

val CiStatus.tone: Tone
  get() = when (this) {
    CiStatus.success -> Tone.Success
    CiStatus.failure -> Tone.Danger
    CiStatus.inProgress, CiStatus.queued -> Tone.Warning
    else -> Tone.Muted
  }

/** A run's, job's or step's outcome as GitHub draws it: a check, a cross, a spinner while it runs. */
@Composable
fun CiStatusIcon(status: CiStatus, modifier: Modifier = Modifier, size: Dp = 16.dp) {
  val theme = ArgusTheme.colors
  val box = modifier.size(size).clearAndSetSemantics { contentDescription = status.label }
  when (status) {
    CiStatus.inProgress -> Box(box, contentAlignment = Alignment.Center) {
      CircularProgressIndicator(Modifier.size(size - 3.dp), color = theme.warning, strokeWidth = 2.dp)
    }
    else -> {
      val glyph = when (status) {
        CiStatus.success -> Icons.ciSuccess
        CiStatus.failure -> Icons.ciFailure
        CiStatus.cancelled -> Icons.ciCancelled
        CiStatus.skipped -> Icons.ciSkipped
        CiStatus.queued -> Icons.clock
        else -> Icons.ciNeutral
      }
      Icon(glyph, null, box, tint = status.tone.color(theme))
    }
  }
}

/** One workflow run: what triggered it, where, and how it went. */
@Composable
fun CiRunRow(run: CiRun, modifier: Modifier = Modifier, selected: Boolean = false, compact: Boolean = false, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    modifier.fillMaxWidth()
      .argusClickable(interaction, label = run.title, ripple = !compact, onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent)
      .padding(horizontal = if (compact) 12.dp else 16.dp, vertical = if (compact) 7.dp else 10.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
  ) {
    CiStatusIcon(run.status, Modifier.padding(top = 2.dp))
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
      Text(run.title, color = theme.text, style = argusFont(if (compact) 13 else 15, FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
      Text(
        "${run.workflowName} #${run.number.toInt()} · ${eventLabel(run.event)} by ${run.actor}",
        color = theme.textMuted, style = argusFont(if (compact) 11 else 12), maxLines = 1, overflow = TextOverflow.Ellipsis,
      )
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        run.branch?.let { branch ->
          Row(Modifier.weight(1f, fill = false), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.branch, null, Modifier.size(11.dp), tint = theme.textSecondary)
            Text(branch, color = theme.textSecondary, style = argusFont(11, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
          }
        }
        Text(PullRequestLabels.relative(run.createdAt), color = theme.textMuted, style = argusFont(11), maxLines = 1)
        Ci.duration(run.startedAt ?: run.createdAt, if (run.status.isActive) null else run.updatedAt)?.let {
          Text(it, color = theme.textMuted, style = argusFont(11), maxLines = 1)
        }
      }
    }
  }
}

/** A job of a run: its name, how long it took, and a chevron into its log. */
@Composable
fun CiJobRow(job: CiJob, modifier: Modifier = Modifier, selected: Boolean = false, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Row(
    modifier.fillMaxWidth()
      .argusClickable(interaction, label = "Log of ${job.name}", onClick = onClick)
      .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent)
      .padding(vertical = 8.dp),
    horizontalArrangement = Arrangement.spacedBy(10.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CiStatusIcon(job.status)
    Text(job.name, Modifier.weight(1f), color = theme.text, style = argusFont(14, FontWeight.Medium), maxLines = 2, overflow = TextOverflow.Ellipsis)
    Ci.duration(job.startedAt, job.completedAt)?.let { Text(it, color = theme.textMuted, style = argusFont(12), maxLines = 1) }
    Icon(Icons.chevronRight, null, Modifier.size(16.dp), tint = theme.textMuted)
  }
}

/** A step of a job, indented under it. */
@Composable
fun CiStepRow(step: CiStep, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Row(
    modifier.fillMaxWidth().padding(start = 26.dp, top = 3.dp, bottom = 3.dp),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    CiStatusIcon(step.status, size = 13.dp)
    Text(
      step.name, Modifier.weight(1f),
      color = if (step.status == CiStatus.skipped) theme.textMuted else theme.textSecondary,
      style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis,
    )
    Ci.duration(step.startedAt, step.completedAt)?.let { Text(it, color = theme.textMuted, style = argusFont(11), maxLines = 1) }
  }
}

/** A failure, warning or notice a job left behind, with where it points. */
@Composable
fun CiAnnotationRow(annotation: CiAnnotation, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val tone = when (annotation.level) {
    CiAnnotationLevel.failure -> Tone.Danger
    CiAnnotationLevel.warning -> Tone.Warning
    else -> Tone.Muted
  }
  Row(modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Icon(if (tone == Tone.Muted) Icons.notifications else Icons.warning, annotation.level.rawValue, Modifier.padding(top = 1.dp).size(14.dp), tint = tone.color(theme))
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      annotation.title?.takeIf { it.isNotBlank() }?.let { Text(it, color = theme.text, style = argusFont(13, FontWeight.Medium)) }
      Text(annotation.message, color = theme.textSecondary, style = argusFont(13))
      annotation.path?.let { path ->
        val line = annotation.line?.toInt()?.let { ":$it" } ?: ""
        Text("$path$line", color = theme.textMuted, style = argusFont(11, mono = true), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
      }
    }
  }
}

/** The status, as a badge for a header. */
@Composable
fun CiStatusBadge(status: CiStatus, modifier: Modifier = Modifier) {
  Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    CiStatusIcon(status, size = 14.dp)
    Badge(status.label, tone = status.tone)
  }
}

/** `push`, `pull_request`, `workflow_dispatch` read as words. */
fun eventLabel(event: String): String = when (event) {
  "push" -> "Push"
  "pull_request", "pull_request_target" -> "Pull request"
  "workflow_dispatch" -> "Manual run"
  "schedule" -> "Schedule"
  "release" -> "Release"
  "merge_group" -> "Merge queue"
  else -> event.replace('_', ' ').replaceFirstChar { it.uppercase() }
}

/** An artifact a run uploaded: name, size or expired, and a download button while it can be fetched. */
@Composable
fun CiArtifactRow(artifact: CiArtifact, modifier: Modifier = Modifier, busy: Boolean = false, onDownload: (() -> Unit)? = null) {
  val theme = ArgusTheme.colors
  Row(modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
    Icon(Icons.file, null, Modifier.size(16.dp), tint = theme.textSecondary)
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
      Text(artifact.name, color = if (artifact.expired) theme.textMuted else theme.text, style = argusFont(14), maxLines = 1, overflow = TextOverflow.MiddleEllipsis)
      Text(if (artifact.expired) "Expired" else Ci.size(artifact.sizeInBytes.toLong()), color = theme.textMuted, style = argusFont(12), maxLines = 1)
    }
    when {
      busy -> CircularProgressIndicator(Modifier.size(16.dp), color = theme.textMuted, strokeWidth = 2.dp)
      onDownload != null && !artifact.expired -> IconBtn(Icons.download, "Download ${artifact.name}", tint = theme.text, onClick = onDownload)
    }
  }
}
