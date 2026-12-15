package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.code.FuzzyFileMatcher
import dev.houwert.argus.core.compare.CompareGroup
import dev.houwert.argus.core.sessions.SessionActivity
import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.CodeSearchMatch
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemoteGitStatus
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteSessionPauseTransition
import dev.houwert.argus.kit.protocol.generated.RemoteSessionAvailability
import dev.houwert.argus.kit.protocol.generated.RemoteSessionKind
import dev.houwert.argus.kit.protocol.generated.RemoteSessionStatus
import dev.houwert.argus.kit.protocol.generated.SessionPullRequest
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateScope
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.ui.code.CodeView
import dev.houwert.argus.ui.files.FileSearchGroupHeader
import dev.houwert.argus.ui.files.FileSearchMatchRow
import dev.houwert.argus.ui.files.FuzzyFileRow
import dev.houwert.argus.ui.sessions.CompareRunHeaderRow
import dev.houwert.argus.ui.sessions.FoldedSessionsLabel
import dev.houwert.argus.ui.sessions.ProjectRootState
import dev.houwert.argus.ui.sessions.SessionRow
import dev.houwert.argus.ui.sessions.SidebarSectionHeader
import dev.houwert.argus.ui.syntax.SyntaxLanguage
import dev.houwert.argus.ui.teammates.TeammateRow
import dev.houwert.argus.ui.usage.UsageLimitsStrip
import dev.houwert.argus.ui.runnerupdates.RunnerUpdatesCard
import dev.houwert.argus.kit.protocol.generated.RunnerInstallMethod
import dev.houwert.argus.kit.protocol.generated.RunnerUpdate
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateStatus
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateStep

private val now = System.currentTimeMillis().toDouble()

private fun runnerUpdate(id: String, name: String, from: String, to: String, status: RunnerUpdateStatus = RunnerUpdateStatus.available) =
  RunnerUpdate(id, name, galleryRunnerIcons[id], from, to, RunnerInstallMethod.npm, status, stepIndex = 0, stepCount = 3, busyAgents = 0, runningAgents = 0)

/** Two outdated runners, one mid-update with live agents on it, one that failed. */
private val runnerUpdateFixtures = listOf(
  runnerUpdate("claude-code", "Claude Code", "2.1.333", "2.1.340"),
  runnerUpdate("codex", "Codex", "0.46.0", "0.48.1"),
  runnerUpdate("gemini", "Gemini CLI", "0.9.0", "0.11.2", RunnerUpdateStatus.updating).copy(
    step = RunnerUpdateStep.verifying, stepLabel = "Checking the installed version", stepIndex = 2, startedAt = now - 5_000, runningAgents = 2,
  ),
  runnerUpdate("copilot", "Copilot CLI", "0.0.330", "0.0.342", RunnerUpdateStatus.failed).copy(
    error = "npm couldn't write to its global folder. Run the update in a terminal with the right permissions.",
  ),
)

private fun session(id: String, branch: String, name: String? = null, status: RemoteSessionStatus = RemoteSessionStatus.ready, pr: SessionPullRequestState? = null) =
  RemoteSession(
    id = id, repoRoot = "/r/argus", kind = RemoteSessionKind.worktree, branch = branch, status = status, displayName = name,
    pullRequest = pr?.let { SessionPullRequest(412.0, it, "https://github.com/acme/argus/pull/412") },
  )

private fun agent(session: String, status: RemoteAgentStatusStatus, minutes: Int) =
  RemoteAgentStatus(agentId = "a-$session", sessionId = session, status = status, lastActivityAt = now - minutes * 60_000)

private val git = RemoteGitStatus("fix-merge", ahead = 2.0, behind = 1.0, dirtyCount = 0.0, stashCount = 0.0, conflictCount = 0.0, detached = false, upstream = "origin/fix-merge", diffAdditions = 120.0, diffDeletions = 18.0)

private val guardrails = AutomationGuardrails(0.7, 1.0, 10.0, 1.0, 30.0, emptyList(), requireCleanCi = false, retryOtherAccounts = false, pushToExistingBranches = false)

private fun teammate(id: String, name: String, tagline: String, color: TeammateColor, symbol: TeammateSymbol?, minutes: Int, working: Boolean = false) =
  TeammateSummary(
    Teammate(
      id, name, id, tagline, color, teammateAvatar(symbol), enabled = true, scope = TeammateScope(emptyList()), sourceIds = emptyList(),
      guardrails = guardrails, createdAt = 0.0, updatedAt = 0.0,
    ),
    dutyCount = 2.0, lastRunAt = now - minutes * 60_000, hasUnreadReport = true, working = working,
  )

/** Home's Teammates section: the unread ones, newest report first. */
private val unreadTeammates = listOf(
  teammate("ci", "Ci Fixer", "Keeps main green", TeammateColor.blue, TeammateSymbol.wrench, 4, working = true),
  teammate("deps", "Dep Bumper", "Weekly dependency updates", TeammateColor.green, TeammateSymbol.shippingbox, 42),
  teammate("review", "Reviewer", "Reads every pull request", TeammateColor.purple, null, 180),
)

private const val SAMPLE = """import SwiftUI

/// A greeting.
struct Greeter {
  let name: String
  func greet() -> String { "Hello, \(name)!" }
}
"""

@Composable
internal fun HomePage() {
  Story("Agent updates") {
    RunnerUpdatesCard(runnerUpdateFixtures)
    RunnerUpdatesCard(runnerUpdateFixtures.take(2), hasControl = false)
  }
  Story("Plan limits") {
    SidebarSectionHeader("Plan limits")
    UsageLimitsStrip(UsageFixtures.limits, Modifier.padding(vertical = 4.dp))
    SidebarSectionHeader("Plan limits, several accounts")
    UsageLimitsStrip(UsageFixtures.pooledLimits, Modifier.padding(vertical = 4.dp))
  }
  Story("Teammates with unread reports") {
    SidebarSectionHeader("Teammates · 4 unread")
    unreadTeammates.forEach { TeammateRow(it, onClick = {}) }
  }
  TeammatesListStories()
  Story("Session rows") {
    SidebarSectionHeader("Needs you")
    SessionRow(session("s1", "fix-merge", "Fix the flaky merge test"), listOf(agent("s1", RemoteAgentStatusStatus.requiresAction, 3)), git = git, detailed = true)
    SessionRow(session("s2", "start-composer", "Unify the start composer", pr = SessionPullRequestState.open).copy(stackLayers = 3), listOf(agent("s2", RemoteAgentStatusStatus.running, 1)))
    SessionRow(session("s3", "stack-child", "Stacked follow-up"), emptyList(), indent = 1, stacked = true, caption = "On top of start-composer")
    SessionRow(session("s4", "setup", "Setting up a worktree", status = RemoteSessionStatus.initializing), emptyList())
    SessionRow(session("s5", "broken", status = RemoteSessionStatus.error).copy(setupError = "npm install failed"), emptyList())
    SessionRow(session("s6", "billing-export", "Billing CSV export").copy(availability = RemoteSessionAvailability.unavailable, pausedAt = now - 4 * 86_400_000.0), emptyList(), detailed = true)
    SessionRow(
      session("s7", "theme-tokens", "Theme token cleanup").copy(
        availability = RemoteSessionAvailability.unavailable, pausedAt = now - 86_400_000.0, pauseTransition = RemoteSessionPauseTransition.resuming,
      ),
      emptyList(),
    )
    SessionRow(session("s8", "external", "Archive on the external disk").copy(availability = RemoteSessionAvailability.unavailable, unavailableVolume = "Samsung T7"), emptyList())
    CompareRunHeaderRow(CompareGroup("c1", listOf(session("c1a", "cmp-a", "Rewrite the parser"), session("c1b", "cmp-b", "Rewrite the parser"))))
    FoldedSessionsLabel("2 done · 1 snoozed", expanded = false)
    ProjectRootState(SessionActivity(session("root", "main"), listOf(agent("root", RemoteAgentStatusStatus.running, 0))), "main")
  }
  Story("Quick open and search rows") {
    val match = FuzzyFileMatcher(listOf("clients/android/ui/src/main/kotlin/CodeView.kt")).search("cv").first()
    FuzzyFileRow(match)
    FuzzyFileRow(match.copy(isBoosted = true))
    FileSearchGroupHeader("packages/host/src/services/session/watcher.ts", 3)
    FileSearchMatchRow(CodeSearchMatch("watcher.ts", line = 42, column = 10, length = 7, preview = "    const watcher = chokidar.watch(path)", previewOffset = 0))
  }
  Story("Code view") {
    Box(Modifier.height(180.dp).padding(vertical = 4.dp)) { CodeView(SAMPLE, SyntaxLanguage.Swift, focusLine = 5) }
  }
}
