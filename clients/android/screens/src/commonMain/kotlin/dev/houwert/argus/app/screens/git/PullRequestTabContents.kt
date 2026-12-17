package dev.houwert.argus.app.screens.git

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusMetrics
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.ReviewGuideTarget
import dev.houwert.argus.core.stores.ViewedFiles
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.protocol.generated.RemoteViewedFileState
import dev.houwert.argus.kit.util.DiffFile
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.DividedColumn
import dev.houwert.argus.ui.components.FileDiffCard
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.components.PersonAvatar
import dev.houwert.argus.ui.components.PullRequestLabels
import dev.houwert.argus.ui.components.ViewedProgressBar
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** The review guide itself on the desktop, as on the Mac; on a phone, the way into its screen. */
@Composable
internal fun PullRequestGuideTab(repo: String, number: Int, detail: RemotePullRequestDetail) {
  val target = ReviewGuideTarget.PullRequest(repo, number, detail.headSha)
  if (!LocalPullRequestDesktop.current) {
    Card { ReviewGuideLink(target, "#$number guide") }
    return
  }
  val host = LocalAppStore.current.host
  val states by host.reviewGuides.states.collectAsState()
  var selected by rememberSaveable(target.key) { mutableStateOf<String?>(null) }
  Column(Modifier.widthIn(max = ArgusMetrics.maxReadingWidth).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(ArgusMetrics.space)) {
    if (selected != null) Btn("All stops", tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icons.menu) { selected = null }
    ReviewGuideContent(target, selected) { selected = it }
    if (hasControl() && states[target.key]?.guide != null) PullRequestReviewBar(repo, number)
  }
}

/** Every commit, newest first; a row opens it on the code host. */
@Composable
internal fun PullRequestCommitsTab(model: PullRequestDetailModel, detail: RemotePullRequestDetail) {
  val theme = ArgusTheme.colors
  val commits = detail.commits.orEmpty().asReversed()
  if (commits.isEmpty()) {
    MutedText("No commits to show.")
    return
  }
  Card {
    DividedColumn {
      for (commit in commits) {
        val interaction = rememberInteraction()
        Row(
          Modifier.fillMaxWidth().argusClickable(interaction, label = commit.subject) { model.open(commit.url) }.padding(vertical = 8.dp),
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          verticalAlignment = Alignment.CenterVertically,
        ) {
          PersonAvatar(commit.author, commit.authorAvatarUrl, size = 18.dp)
          Column(Modifier.weight(1f)) {
            Text(commit.subject, color = theme.text, style = argusFont(13), maxLines = 2, overflow = TextOverflow.Ellipsis)
            MutedText("${commit.author ?: "Someone"} · ${PullRequestLabels.relative(commit.date)}", maxLines = 1)
          }
          Text(commit.shortOid, color = theme.textSecondary, style = argusFont(11, mono = true))
        }
      }
    }
  }
}

/** Every changed file, folded; a viewed one stays folded, as on GitHub. */
@Composable
internal fun PullRequestFilesTab(files: List<DiffFile>?, failure: String?, viewed: ViewedFiles, control: Boolean) {
  val scope = rememberCoroutineScope()
  val states by viewed.states.collectAsState()
  val viewedError by viewed.error.collectAsState()
  when {
    files == null && failure != null -> MutedText("Couldn't load the files — $failure")
    files == null -> Loading("Loading changes")
    files.isEmpty() -> MutedText("No changes to show.")
    else -> {
      ViewedProgressBar(files.count { states[it.displayPath] == RemoteViewedFileState.viewed }, files.size)
      viewedError?.let { Banner(it, tone = Tone.Danger) }
      for (file in files) {
        FileDiffCard(
          file, viewedState = states[file.displayPath], showsViewed = true,
          onViewedChange = if (control) { on -> scope.launch { viewed.set(file.displayPath, on) } } else null,
        )
      }
    }
  }
}

private fun number(detail: RemotePullRequestDetail) = detail.number.toInt()

/** The confirmation a lifecycle action waits on, naming the code host. */
@Composable
internal fun PullRequestPromptDialog(model: PullRequestDetailModel, detail: RemotePullRequestDetail?) {
  val prompt = model.prompt ?: return
  detail ?: return
  val host = PullRequestDetailModel.hostName(detail)
  val dismiss = { model.prompt = null }
  val confirm = { model.confirm(prompt) }
  when (prompt) {
    PullRequestPrompt.Ready ->
      ConfirmDialog("Mark ready for review on $host?", "Reviewers are notified and it can merge once approved.", "Ready for review", onDismiss = dismiss, onConfirm = confirm)
    PullRequestPrompt.Close ->
      ConfirmDialog("Close this pull request on $host?", "It can be reopened later.", "Close", destructive = true, onDismiss = dismiss, onConfirm = confirm)
    PullRequestPrompt.Reopen ->
      ConfirmDialog("Reopen this pull request on $host?", null, "Reopen", onDismiss = dismiss, onConfirm = confirm)
    PullRequestPrompt.DeleteBranch ->
      ConfirmDialog("Delete ${detail.headRef} on $host?", "The merged branch is removed from the remote.", "Delete branch", destructive = true, onDismiss = dismiss, onConfirm = confirm)
    is PullRequestPrompt.Merge ->
      if (prompt.bypass) {
        ConfirmDialog(
          "Bypass rules and merge ${PullRequestLabels.ref(number(detail), detail.url)}?",
          "Required checks and reviews are skipped on $host. ${prompt.strategy.label}; this can't be undone from here.", prompt.strategy.label,
          destructive = true, onDismiss = dismiss, onConfirm = confirm,
        )
      } else {
        ConfirmDialog("Merge this pull request?", "${prompt.strategy.label} on $host. This can't be undone from here.", "Merge", onDismiss = dismiss, onConfirm = confirm)
      }
    PullRequestPrompt.Comment ->
      ConfirmDialog(
        "Post this comment on $host?", "It's posted as you, on ${detail.repo} ${PullRequestLabels.ref(number(detail), detail.url)}.", "Comment",
        onDismiss = dismiss, onConfirm = confirm,
      )
    PullRequestPrompt.SaveBody ->
      ConfirmDialog(
        "Save the description on $host?", "It replaces the description of ${detail.repo} ${PullRequestLabels.ref(number(detail), detail.url)}, as you.", "Save",
        onDismiss = dismiss, onConfirm = confirm,
      )
  }
}
