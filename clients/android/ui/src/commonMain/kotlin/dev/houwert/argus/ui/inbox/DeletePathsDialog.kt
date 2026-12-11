package dev.houwert.argus.ui.inbox

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.settings.WorktreeCleanupFormat
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.DeletePathsEntry
import dev.houwert.argus.kit.protocol.generated.DeletePathsPreview
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** Where a `delete_paths` confirmation is: measuring, measured, or unable to measure. */
sealed interface DeletePathsState {
  data object Measuring : DeletePathsState
  data class Ready(val preview: DeletePathsPreview) : DeletePathsState
  data class Failed(val message: String) : DeletePathsState

  /** Any refusal means the computer deletes none of it. */
  val canDelete: Boolean get() = this is Ready && preview.refusals.isEmpty()
}

/** Measures the paths when it opens, then deletes them for good on confirm; a failure stays in the dialog. */
@Composable
fun DeletePathsDialog(
  label: String,
  preview: suspend () -> Result<DeletePathsPreview>,
  delete: suspend () -> String?,
  onDismiss: () -> Unit,
) {
  var state by remember { mutableStateOf<DeletePathsState>(DeletePathsState.Measuring) }
  var deleting by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()
  LaunchedEffect(Unit) {
    state = preview().fold({ DeletePathsState.Ready(it) }, { DeletePathsState.Failed(HostStore.describe(it)) })
  }
  DeletePathsAlert(
    label, state, deleting, error,
    onConfirm = {
      deleting = true
      error = null
      scope.launch {
        val failure = delete()
        deleting = false
        if (failure == null) onDismiss() else error = failure
      }
    },
    onDismiss = { if (!deleting) onDismiss() },
  )
}

/** The dialog itself, stateless so the gallery can show each state. */
@Composable
fun DeletePathsAlert(
  label: String,
  state: DeletePathsState,
  deleting: Boolean,
  error: String?,
  onConfirm: () -> Unit,
  onDismiss: () -> Unit,
) {
  val theme = ArgusTheme.colors
  AlertDialog(
    onDismissRequest = onDismiss,
    containerColor = theme.surface,
    title = { Text("Delete these files?", color = theme.text, style = argusFont(18, FontWeight.SemiBold)) },
    text = {
      Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) { DeletePathsBody(state, error) }
    },
    confirmButton = {
      Btn(label, tone = ButtonTone.Danger, small = true, hugs = true, busy = deleting, enabled = state.canDelete && !deleting, onClick = onConfirm)
    },
    dismissButton = { Btn("Cancel", tone = ButtonTone.Ghost, small = true, hugs = true, enabled = !deleting, onClick = onDismiss) },
  )
}

/** What would go and what it frees; refusals and failures as banners above the list. */
@Composable
fun DeletePathsBody(state: DeletePathsState, error: String?, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
    error?.let { SelectionContainer { Banner(it, tone = Tone.Danger, title = "Couldn't delete") } }
    when (state) {
      DeletePathsState.Measuring ->
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
          CircularProgressIndicator(Modifier.size(14.dp), color = theme.textMuted, strokeWidth = 2.dp)
          MutedText("Measuring")
        }
      is DeletePathsState.Failed -> SelectionContainer { Banner(state.message, tone = Tone.Danger, title = "Couldn't measure") }
      is DeletePathsState.Ready -> {
        val preview = state.preview
        if (preview.refusals.isNotEmpty()) {
          Banner(ProposalText.refusals(preview.refusals), tone = Tone.Danger, title = "Argus won't delete any of these")
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { preview.entries.forEach { PathRow(it) } }
        Text("Frees ${WorktreeCleanupFormat.bytes(preview.totalBytes)}", color = theme.text, style = argusFont(14, FontWeight.SemiBold))
      }
    }
    MutedText("Deleted permanently, not moved to the Trash.")
  }
}

@Composable
private fun PathRow(entry: DeletePathsEntry) {
  val theme = ArgusTheme.colors
  val gone = entry.bytes == null
  Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    Icon(ArgusIcon.folder, null, Modifier.size(16.dp), tint = theme.textMuted)
    Text(
      entry.path, Modifier.weight(1f), color = if (gone) theme.textMuted else theme.text, style = argusFont(12, mono = true),
      maxLines = 1, overflow = TextOverflow.MiddleEllipsis,
    )
    Text(
      entry.bytes?.let(WorktreeCleanupFormat::bytes) ?: "Already gone",
      color = if (gone) theme.textMuted else theme.textSecondary, style = argusFont(12),
    )
  }
}
