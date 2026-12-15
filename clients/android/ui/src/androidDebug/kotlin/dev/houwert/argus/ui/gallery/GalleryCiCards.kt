package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.ci.CiCardEntry
import dev.houwert.argus.core.routing.WatchedCi
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiCardRowStep
import dev.houwert.argus.kit.protocol.generated.CiCardUnavailable
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiRunCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.transcript.CiCardActions
import dev.houwert.argus.ui.transcript.CiCheckRowsView
import dev.houwert.argus.ui.transcript.CiRunCardView
import dev.houwert.argus.ui.transcript.LocalCiCardClock
import dev.houwert.argus.ui.transcript.LocalCiWatchCard
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.PullRequestReference
import dev.houwert.argus.ui.transcript.PullRequestReferenceBody
import dev.houwert.argus.ui.transcript.ToolCallCard
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import java.time.Instant
import kotlinx.serialization.json.JsonPrimitive

/** The Actions cards' story ids, each its own story when the gallery opens on it. */
internal val CI_CARD_STORIES = listOf("transcript/ci-run-card", "transcript/ci-checks-card", "transcript/ci-watch")

/** A run mid-afternoon: CI on a pull request, seven jobs, as the host's card reads it. */
private object CiCardFixtures {
  val now: Instant = Instant.parse("2026-12-15T14:30:00Z")
  private fun ago(seconds: Long) = now.minusSeconds(seconds).toString()
  private val noActions = { }
  val actions = CiCardActions(open = noActions, openRow = { }, openOnGitHub = noActions)

  fun run(status: CiStatus, attempt: Int = 1, title: String = "fix(auth): refresh tokens before they lapse") = CiRun(
    id = 9_120_004_412.0, number = 482.0, attempt = attempt.toDouble(), title = title, workflowId = 1.0, workflowName = "CI",
    workflowPath = ".github/workflows/ci.yml", event = "pull_request", branch = "fix/token-refresh", headSha = "a1b2c3d", status = status,
    actor = "douwe", createdAt = ago(400), updatedAt = ago(if (status == CiStatus.inProgress || status == CiStatus.queued) 5 else 40),
    startedAt = if (status == CiStatus.queued) null else ago(380), url = "https://github.com/acme/luma/actions/runs/9120004412",
  )

  fun row(id: Int, name: String, status: CiStatus, start: Long? = 360, took: Long = 0, step: Triple<String, Int, Int>? = null, description: String? = null, job: Boolean = true) =
    CiCardRow(
      id = "job:$id", name = name, status = status, startedAt = start?.let(::ago),
      completedAt = if (start != null && status != CiStatus.inProgress && status != CiStatus.queued) ago(start - took) else null,
      step = step?.let { CiCardRowStep(it.first, it.second.toDouble(), it.third.toDouble()) },
      runId = if (job) 9_120_004_412.0 else null, jobId = if (job) (31_000_000_000L + id).toDouble() else null,
      url = "https://github.com/acme/luma/actions/runs/9120004412/job/$id", description = description,
    )

  val running = listOf(
    row(1, "lint", CiStatus.success, took = 48),
    row(2, "typecheck", CiStatus.success, took = 71),
    row(3, "test (node 24)", CiStatus.inProgress, step = Triple("pnpm test", 4, 9)),
    row(4, "build", CiStatus.inProgress, start = 120, step = Triple("Build", 4, 9)),
    row(5, "e2e (chromium)", CiStatus.queued, start = null),
    row(6, "e2e (webkit)", CiStatus.queued, start = null),
    row(7, "deploy preview", CiStatus.queued, start = null),
  )
  val passed = listOf("lint", "typecheck", "test (node 24)", "build", "e2e (chromium)", "e2e (webkit)", "deploy preview")
    .mapIndexed { i, name -> row(i + 1, name, CiStatus.success, took = 40L + i * 20) }
  val failed = listOf(
    row(3, "test (node 24)", CiStatus.failure, took = 212, step = Triple("pnpm test", 4, 9)),
    row(5, "e2e (chromium)", CiStatus.failure, took = 300, step = Triple("Run Playwright", 6, 8)),
    row(1, "lint", CiStatus.success, took = 48),
    row(2, "typecheck", CiStatus.success, took = 71),
    row(4, "build", CiStatus.success, took = 160),
    row(6, "e2e (webkit)", CiStatus.success, took = 280),
    row(7, "deploy preview", CiStatus.skipped, start = null),
  )
  val cancelled = listOf(
    row(1, "lint", CiStatus.success, took = 48),
    row(2, "typecheck", CiStatus.success, took = 71),
    row(3, "test (node 24)", CiStatus.inProgress, step = Triple("pnpm test", 4, 9)),
    row(5, "e2e (chromium)", CiStatus.queued, start = null),
  )

  fun card(status: CiStatus, rows: List<CiCardRow>, attempt: Int = 1, unavailable: CiCardUnavailable? = null) =
    CiRunCard("acme/luma", run(status, attempt), rows, unavailable, "s1")

  fun entry(card: CiRunCard, stale: Boolean = false) = CiCardEntry(card, if (stale) now.minusSeconds(200) else now, stale)

  val checks = listOf(
    row(3, "CI / test (node 24)", CiStatus.failure, took = 212, step = Triple("pnpm test", 4, 9)),
    row(4, "CI / build", CiStatus.inProgress, start = 120, step = Triple("Build", 4, 9)),
    row(8, "Vercel – luma", CiStatus.inProgress, start = 90, description = "Building preview", job = false),
    row(5, "CI / e2e (chromium)", CiStatus.queued, start = null),
    row(1, "CI / lint", CiStatus.success, took = 48),
    row(9, "codecov/patch", CiStatus.success, took = 4, description = "84.1% of diff hit (target 80%)", job = false),
    row(2, "CI / typecheck", CiStatus.success, took = 71),
  )

  fun checksEntry(rows: List<CiCardRow>) = CiCardEntry(CiChecksCard("acme/luma", 482.0, "a1b2c3d", rows, null, "s1"), now)

  val pullRequest = PullRequestReference("#482", "Refresh tokens before they lapse", SessionPullRequestState.open, "1 failing", Tone.Danger, "Review required" to Tone.Warning)
  val passing = PullRequestReference("#479", "Fuzzy match on titles", SessionPullRequestState.open, "Checks passed", Tone.Success, "Approved" to Tone.Success)
}

/** Every Actions card story, or only [id]'s when the gallery opens on one. */
@Composable
internal fun CiCardStories(id: String? = null) {
  CompositionLocalProvider(LocalCiCardClock provides CiCardFixtures.now) {
    if (id == null || id == CI_CARD_STORIES[0]) Story("Actions run card") { RunCardStates() }
    if (id == null || id == CI_CARD_STORIES[1]) Story("Pull request checks") { ChecksCards() }
    if (id == null || id == CI_CARD_STORIES[2]) Story("Watching CI from a tool call") { WatchCards() }
  }
}

@Composable
private fun RunCardStates() {
  val f = CiCardFixtures
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    CiRunCardView(f.entry(f.card(CiStatus.queued, emptyList())), "CI run", f.actions)
    CiRunCardView(f.entry(f.card(CiStatus.queued, f.running.map { it.copy(status = CiStatus.queued, startedAt = null, step = null) }, attempt = 2)), "CI run", f.actions)
    CiRunCardView(f.entry(f.card(CiStatus.inProgress, f.running)), "CI run", f.actions)
    CiRunCardView(f.entry(f.card(CiStatus.success, f.passed)), "CI run", f.actions)
    // Folded "7 jobs passed", opened: the rows and "Show fewer".
    CiRunCardView(f.entry(f.card(CiStatus.success, f.passed)), "CI run", f.actions, initiallyExpanded = true)
    CiRunCardView(f.entry(f.card(CiStatus.failure, f.failed)), "CI run", f.actions)
    CiRunCardView(f.entry(f.card(CiStatus.failure, f.failed)), "CI run", f.actions, initiallyExpanded = true)
    CiRunCardView(f.entry(f.card(CiStatus.cancelled, f.cancelled)), "CI run", f.actions)
    CiRunCardView(f.entry(f.card(CiStatus.inProgress, emptyList(), unavailable = CiCardUnavailable.noGh)), "CI #482", f.actions)
    CiRunCardView(f.entry(CiRunCard("acme/luma", null, emptyList(), CiCardUnavailable.notFound, null)), "Nightly release", f.actions)
    // Rate-limited before any read: retried every 10 s.
    CiRunCardView(f.entry(CiRunCard("acme/luma", null, emptyList(), CiCardUnavailable.rateLimited, null), stale = true), "Deploy #311", f.actions)
    CiRunCardView(f.entry(f.card(CiStatus.inProgress, f.running), stale = true), "CI run", f.actions)
  }
}

@Composable
private fun ChecksCards() {
  val f = CiCardFixtures
  Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Card(onClick = {}) { PullRequestReferenceBody(f.pullRequest) { CiCheckRowsView(f.checksEntry(f.checks)) { } } }
    Card(onClick = {}) { PullRequestReferenceBody(f.pullRequest) { CiCheckRowsView(f.checksEntry(f.checks), initiallyExpanded = true) { } } }
    Card(onClick = {}) { PullRequestReferenceBody(f.passing) { CiCheckRowsView(f.checksEntry(f.passed)) { } } }
  }
}

@Composable
private fun WatchCards() {
  val f = CiCardFixtures
  val scope = rememberCoroutineScope()
  val env = remember { TranscriptEnvironment(HostStore(scope), "gallery-agent", scope = scope) }
  val watch: @Composable (WatchedCi, String?) -> Unit = { watched, _ ->
    when (watched) {
      is WatchedCi.Run -> CiRunCardView(f.entry(f.card(CiStatus.inProgress, f.running)), "Run ${watched.runId}", f.actions)
      is WatchedCi.Checks -> Card(onClick = {}) {
        PullRequestReferenceBody(f.pullRequest) { CiCheckRowsView(f.checksEntry(f.checks)) { } }
      }
    }
  }
  CompositionLocalProvider(LocalTranscript provides env, LocalCiWatchCard provides watch) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
      ToolCallCard(bash("w1", "gh run watch 9120004412 --exit-status", RemoteToolCallStatus.running))
      ToolCallCard(bash("w2", "gh pr checks --watch --fail-fast", RemoteToolCallStatus.running))
    }
  }
}

private fun bash(id: String, command: String, status: RemoteToolCallStatus) =
  RemoteToolCall(id, "Bash", mapOf("command" to JsonPrimitive(command), "description" to JsonPrimitive("Watch CI")), emptyList(), status = status)
