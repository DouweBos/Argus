package dev.houwert.argus.app.screens.start

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.IssueSource
import dev.houwert.argus.core.stores.PickedIssue
import dev.houwert.argus.core.stores.githubIssueRepos
import dev.houwert.argus.core.stores.githubIssues
import dev.houwert.argus.core.stores.integrations
import dev.houwert.argus.core.stores.issueSources
import dev.houwert.argus.core.stores.linearIssues
import dev.houwert.argus.core.stores.loadGithubIssueAvailability
import dev.houwert.argus.core.stores.loadIntegrations
import dev.houwert.argus.ui.integrations.IssuePickerSheet

/** Where a start in [repoRoot] can take issues from: Linear when connected, GitHub when the project is there. */
@Composable
internal fun rememberIssueSources(host: HostStore, repoRoot: String?): List<IssueSource> {
  val integrations by host.integrations.collectAsState()
  val githubRepos by host.githubIssueRepos.collectAsState()
  LaunchedEffect(host) { host.loadIntegrations() }
  LaunchedEffect(host, repoRoot) { repoRoot?.let { host.loadGithubIssueAvailability(it) } }
  return remember(integrations, githubRepos, repoRoot) { host.issueSources(repoRoot) }
}

/** The issue picker for a start in [repoRoot], searching each source as the computer has it. */
@Composable
internal fun StartIssuePicker(
  host: HostStore,
  repoRoot: String,
  sources: List<IssueSource>,
  selection: List<PickedIssue>,
  onSelectionChange: (List<PickedIssue>) -> Unit,
  onDismiss: () -> Unit,
) {
  IssuePickerSheet(
    selection, onSelectionChange, sources,
    search = { source, query ->
      when (source) {
        IssueSource.Linear -> host.linearIssues(query).map { PickedIssue.Linear(it) }
        IssueSource.Github -> host.githubIssues(repoRoot, query).orEmpty().map { PickedIssue.Github(it) }
      }
    },
    onDismiss = onDismiss,
  )
}
