package dev.houwert.argus.desktop.git

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.git.GitHistory
import dev.houwert.argus.core.git.GitWorkspace
import dev.houwert.argus.core.git.HistoryEntry
import dev.houwert.argus.core.git.RefLabel
import dev.houwert.argus.core.git.commitPatch
import dev.houwert.argus.core.git.log
import dev.houwert.argus.core.routing.GitRoute
import dev.houwert.argus.desktop.shell.ContextMenuBox
import dev.houwert.argus.kit.protocol.generated.GitCommit
import dev.houwert.argus.kit.util.DiffParser
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.FileDiffCard
import dev.houwert.argus.ui.components.GitGraphCell
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.PanelHeader
import dev.houwert.argus.ui.components.QuietEmptyState
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter

private val ROW_HEIGHT = 28.dp

/**
 * The history graph across every branch, or filtered to the branch or tag in the route; a commit
 * in the route opens its details beside the list.
 */
@Composable
internal fun HistoryView(workspace: GitWorkspace, view: GitRoute, go: (GitRoute) -> Unit, ask: ((RefDialog) -> Unit)?) {
  val generation by workspace.generation.collectAsState()
  val status by workspace.status.collectAsState()
  var commits by remember(workspace) { mutableStateOf<List<GitCommit>?>(null) }
  // A commit made elsewhere moves HEAD; the branch in the status is the cheapest sign of it.
  LaunchedEffect(workspace, generation, status?.branch, status?.ahead) { workspace.log()?.let { commits = it } }
  val ref = view.historyRef
  val selected = (view as? GitRoute.Commit)?.hash
  val all = commits
  if (all == null) {
    Loading("Loading history", Modifier.fillMaxSize())
    return
  }
  val entries = remember(all, ref) { GitHistory.entries(all, ref) }
  val list = @Composable {
    Column(Modifier.fillMaxSize()) {
      if (ref != null) {
        PanelHeader("History of $ref", detail = "${entries.size} commits") {
          Btn("All branches", tone = ButtonTone.Ghost, small = true, hugs = true) { go(GitRoute.History) }
        }
      }
      if (entries.isEmpty()) {
        QuietEmptyState(Icon.history, if (ref == null) "No commits yet" else "$ref isn't in the loaded history", Modifier.fillMaxSize())
      } else {
        CommitList(entries, selected, go, ask)
      }
    }
  }
  if (selected == null) {
    list()
  } else {
    SplitPanes(leftWidth = 560.dp, left = list) {
      val commit = all.firstOrNull { it.hash == selected }
      if (commit == null) QuietEmptyState(Icon.history, "Commit not in the loaded history", Modifier.fillMaxSize())
      else CommitDetail(workspace, commit)
    }
  }
}

@Composable
private fun CommitList(entries: List<HistoryEntry>, selected: String?, go: (GitRoute) -> Unit, ask: ((RefDialog) -> Unit)?) {
  val state = rememberLazyListState()
  LaunchedEffect(selected) {
    val index = entries.indexOfFirst { it.commit.hash == selected }
    if (index >= 0 && state.layoutInfo.visibleItemsInfo.none { it.index == index }) state.scrollToItem(maxOf(0, index - 5))
  }
  val lanes = remember(entries) { entries.maxOf { it.row.laneCount } }
  LazyColumn(Modifier.fillMaxSize(), state) {
    items(entries, key = { it.commit.hash }) { entry ->
      val hash = entry.commit.hash
      val menu: (@Composable androidx.compose.foundation.layout.ColumnScope.(() -> Unit) -> Unit)? = ask?.let { open ->
        { dismiss ->
          MenuItem("New branch here", dismiss) { open(RefDialog.NewBranch(hash)) }
          MenuItem("New tag here", dismiss) { open(RefDialog.NewTag(hash)) }
        }
      }
      ContextMenuBox(menu = menu) { CommitRow(entry, lanes, hash == selected) { go(GitRoute.Commit(hash)) } }
    }
  }
}

@Composable
private fun CommitRow(entry: HistoryEntry, lanes: Int, selected: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  val commit = entry.commit
  androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
    // Narrow panels keep the graph, the refs and the subject; author and date go first.
    val roomy = maxWidth > 640.dp
    val medium = maxWidth > 480.dp
    Row(
      Modifier.fillMaxWidth().height(ROW_HEIGHT)
        .argusClickable(interaction, label = commit.subject, ripple = false, onClick = onClick)
        .background(if (selected) theme.selection else if (interaction.hovered) theme.bgHover else Color.Transparent)
        .padding(start = 8.dp, end = 12.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      GitGraphCell(entry.row, ROW_HEIGHT, minLanes = lanes)
      for (label in entry.refs) RefPill(label)
      Text(commit.subject, Modifier.weight(1f), color = theme.text, style = argusFont(13), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (roomy) Text(commit.author, Modifier.width(120.dp), color = theme.textSecondary, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
      if (medium) Text(shortDate(commit.date), Modifier.width(76.dp), color = theme.textMuted, style = argusFont(12), maxLines = 1)
      Text(commit.abbreviatedHash, color = theme.textMuted, style = argusFont(12, mono = true), maxLines = 1, softWrap = false)
    }
  }
}

@Composable
internal fun RefPill(label: RefLabel) {
  val theme = ArgusTheme.colors
  val (fill, ink) = when (label.kind) {
    RefLabel.Kind.Head -> theme.accentSoft to theme.accent
    RefLabel.Kind.Tag -> theme.warningSoft to theme.warning
    RefLabel.Kind.Remote -> theme.bgTertiary to theme.textSecondary
    RefLabel.Kind.Branch -> theme.successSoft to theme.success
  }
  Text(
    label.name,
    Modifier.background(fill, RoundedCornerShape(4.dp)).padding(horizontal = 5.dp, vertical = 1.dp),
    color = ink, style = argusFont(11, FontWeight.Medium), maxLines = 1,
  )
}

@Composable
private fun CommitDetail(workspace: GitWorkspace, commit: GitCommit) {
  val theme = ArgusTheme.colors
  var patch by remember(commit.hash) { mutableStateOf<String?>(null) }
  LaunchedEffect(commit.hash) { patch = workspace.commitPatch(commit.hash) ?: "" }
  val files = remember(patch) { patch?.let(DiffParser::parse) }
  Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
    SelectionContainer {
      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(commit.subject, color = theme.text, style = argusFont(16, FontWeight.SemiBold))
        if (commit.body.isNotBlank()) Text(commit.body.trim(), color = theme.textSecondary, style = argusFont(13))
        Text("${commit.author} <${commit.authorEmail}>  ·  ${longDate(commit.date)}", color = theme.textMuted, style = argusFont(12))
        Text(commit.hash, color = theme.textMuted, style = argusFont(12, mono = true))
      }
    }
    when {
      files == null -> Loading("Loading changes")
      files.isEmpty() -> Text(
        if (commit.parentHash.contains(' ')) "A merge commit; its changes are on the merged branch." else "No file changes.",
        color = theme.textMuted, style = argusFont(13),
      )
      else -> for (file in files) FileDiffCard(file)
    }
  }
}

private fun shortDate(iso: String): String =
  runCatching { OffsetDateTime.parse(iso).format(DateTimeFormatter.ofPattern("d MMM yy")) }.getOrDefault(iso.take(10))

private fun longDate(iso: String): String =
  runCatching { OffsetDateTime.parse(iso).format(DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm")) }.getOrDefault(iso)
