package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.input.pointer.isShiftPressed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.kit.util.DiffFile
import dev.houwert.argus.kit.util.DiffHunk
import dev.houwert.argus.kit.util.DiffLine
import dev.houwert.argus.kit.util.DiffLineKind
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.ConfirmDialog
import dev.houwert.argus.ui.components.DiffColors
import dev.houwert.argus.ui.components.PanelHeader
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/**
 * One file's diff with staging controls: each hunk stages, unstages or discards whole, and clicking
 * changed lines (shift-click for a run) narrows the hunk's action to those lines.
 */
@Composable
internal fun StageableDiffView(workspace: GitWorkspace, file: DiffFile, staged: Boolean) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  val generation by workspace.generation.collectAsState()
  // Ids are per parse, so a reload or another file starts with nothing picked.
  var selection by remember(file, generation) { mutableStateOf(LineSelection()) }
  var discarding by remember(file) { mutableStateOf<Pair<DiffHunk, Set<Int>>?>(null) }
  Column(Modifier.fillMaxSize()) {
    PanelHeader(file.displayPath, detail = if (staged) "Staged" else "Unstaged") {
      Text("+${file.additions} −${file.deletions}", color = theme.textMuted, style = argusFont(12, mono = true))
    }
    if (file.isBinary) {
      Text("Binary file, nothing to show.", Modifier.padding(16.dp), color = theme.textMuted, style = argusFont(13))
      return
    }
    val widest = remember(file) { file.hunks.maxOfOrNull { h -> h.lines.maxOfOrNull { it.text.length } ?: 0 } ?: 0 }
    BoxWithConstraints(Modifier.fillMaxSize()) {
      val viewport = maxWidth
      val contentWidth = maxOf(viewport, (widest * 7.4f + 110f).dp)
      Box(Modifier.fillMaxSize().horizontalScroll(rememberScrollState())) {
        LazyColumn(Modifier.width(contentWidth).fillMaxHeight()) {
          for ((index, hunk) in file.hunks.withIndex()) {
            item(key = "h$index") {
              val picked = selection.ids.filterTo(HashSet()) { id -> hunk.lines.any { it.id == id } }
              HunkBar(hunk, picked.size, staged, contentWidth = viewport,
                onStage = {
                  DesktopTelemetry.capture(DesktopTelemetryEvent.GitPatchApplied(if (staged) "unstage" else "stage", if (picked.isEmpty()) "hunk" else "lines"))
                  scope.launch {
                    when {
                      picked.isEmpty() && staged -> workspace.unstageHunk(file, hunk)
                      picked.isEmpty() -> workspace.stageHunk(file, hunk)
                      staged -> workspace.unstageLines(file, hunk, picked)
                      else -> workspace.stageLines(file, hunk, picked)
                    }
                  }
                },
                onDiscard = { discarding = hunk to picked },
              )
            }
            items(hunk.lines, key = { "l${it.id}" }) { line ->
              DiffLineRow(line, line.id in selection.ids) { shift -> selection = selection.click(hunk, line, shift) }
            }
          }
        }
      }
    }
  }
  discarding?.let { (hunk, picked) ->
    ConfirmDialog(
      title = if (picked.isEmpty()) "Discard this hunk?" else "Discard ${picked.size} selected lines?",
      message = "The changes are lost. This can't be undone.",
      confirmLabel = "Discard",
      destructive = true,
      onConfirm = {
        DesktopTelemetry.capture(DesktopTelemetryEvent.GitPatchApplied("discard", if (picked.isEmpty()) "hunk" else "lines"))
        scope.launch {
          if (picked.isEmpty()) workspace.discardHunk(file, hunk, staged) else workspace.discardLines(file, hunk, picked)
        }
      },
      onDismiss = { discarding = null },
    )
  }
}

/** Picked changed lines: a click toggles one, a shift-click picks the run from the last click. */
internal data class LineSelection(val ids: Set<Int> = emptySet(), val anchor: Int? = null) {
  fun click(hunk: DiffHunk, line: DiffLine, shift: Boolean): LineSelection {
    if (line.kind != DiffLineKind.ADD && line.kind != DiffLineKind.REMOVE) return this
    val from = hunk.lines.indexOfFirst { it.id == anchor }
    if (shift && from >= 0) {
      val to = hunk.lines.indexOf(line)
      val run = hunk.lines.subList(minOf(from, to), maxOf(from, to) + 1)
        .filter { it.kind == DiffLineKind.ADD || it.kind == DiffLineKind.REMOVE }.map { it.id }
      return copy(ids = ids + run)
    }
    return LineSelection(if (line.id in ids) ids - line.id else ids + line.id, line.id)
  }
}

@Composable
private fun HunkBar(hunk: DiffHunk, picked: Int, staged: Boolean, contentWidth: androidx.compose.ui.unit.Dp, onStage: () -> Unit, onDiscard: () -> Unit) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth().height(34.dp).background(theme.bgTertiary).padding(start = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    // Controls stay on screen while long lines scroll sideways.
    Row(Modifier.width(contentWidth - 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
      Text(hunk.header, Modifier.weight(1f), color = theme.textMuted, style = argusFont(11, mono = true), maxLines = 1, overflow = TextOverflow.Ellipsis)
      val noun = if (picked == 0) "hunk" else if (picked == 1) "line" else "$picked lines"
      Btn("Discard $noun", tone = ButtonTone.Ghost, small = true, hugs = true, onClick = onDiscard)
      Btn(if (staged) "Unstage $noun" else "Stage $noun", tone = ButtonTone.Secondary, small = true, hugs = true, onClick = onStage)
    }
  }
}

@Composable
private fun DiffLineRow(line: DiffLine, picked: Boolean, onClick: (shift: Boolean) -> Unit) {
  val theme = ArgusTheme.colors
  val changed = line.kind == DiffLineKind.ADD || line.kind == DiffLineKind.REMOVE
  val band = if (picked) theme.accentSoft else DiffColors.band(line.kind, theme)
  Row(
    Modifier.fillMaxWidth().background(band)
      .then(
        if (!changed) Modifier
        else Modifier.pointingHand().pointerInput(line.id) {
          awaitEachGesture {
            awaitFirstDown()
            val shift = currentEvent.keyboardModifiers.isShiftPressed
            if (waitForUpOrCancellation() != null) onClick(shift)
          }
        },
      ),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Box(Modifier.width(3.dp).height(18.dp).background(if (picked) theme.accent else Color.Transparent))
    Text(line.oldNumber?.toString() ?: "", Modifier.width(44.dp).padding(end = 6.dp), color = theme.textMuted, style = argusFont(11, mono = true), maxLines = 1)
    Text(line.newNumber?.toString() ?: "", Modifier.width(44.dp).padding(end = 6.dp), color = theme.textMuted, style = argusFont(11, mono = true), maxLines = 1)
    Text(
      DiffColors.sign(line.kind) + line.text, color = DiffColors.text(line.kind, theme),
      style = argusFont(12, mono = true), softWrap = false, maxLines = 1,
    )
  }
}
