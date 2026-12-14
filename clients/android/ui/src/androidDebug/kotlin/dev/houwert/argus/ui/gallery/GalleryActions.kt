package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.ci.CiDispatchValues
import dev.houwert.argus.core.ci.CiLog
import dev.houwert.argus.kit.protocol.generated.CiArtifact
import dev.houwert.argus.kit.protocol.generated.CiDispatchForm
import dev.houwert.argus.kit.protocol.generated.CiDispatchInput
import dev.houwert.argus.kit.protocol.generated.CiDispatchInputType
import dev.houwert.argus.ui.code.CodeView
import dev.houwert.argus.ui.components.CiArtifactRow
import dev.houwert.argus.ui.components.CiDispatchFormView
import dev.houwert.argus.ui.components.CiRefField
import dev.houwert.argus.ui.components.CiWorkflowFileHeader
import dev.houwert.argus.ui.syntax.SyntaxLanguage
import dev.houwert.argus.kit.protocol.generated.CiAnnotation
import dev.houwert.argus.kit.protocol.generated.CiAnnotationLevel
import dev.houwert.argus.kit.protocol.generated.CiJob
import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.protocol.generated.CiStep
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.CiAnnotationRow
import dev.houwert.argus.ui.components.CiJobRow
import dev.houwert.argus.ui.components.CiLogView
import dev.houwert.argus.ui.components.CiRunRow
import dev.houwert.argus.ui.components.CiStatusBadge
import dev.houwert.argus.ui.components.CiStepRow
import dev.houwert.argus.ui.components.ListSection
import java.time.Instant
import java.time.temporal.ChronoUnit

/** A repository's Actions as they look mid-afternoon: one run going, one failed, one queued, the rest settled. */
internal object CiFixtures {
  private val now: Instant = Instant.now()
  private fun ago(minutes: Long): String = now.minus(minutes, ChronoUnit.MINUTES).toString()

  private fun run(id: Int, title: String, workflow: String, status: CiStatus, minutesAgo: Long, took: Long, branch: String = "main", event: String = "push", actor: String = "douwe") =
    CiRun(
      id = (9_100_000_000L + id).toDouble(), number = (480 + id).toDouble(), attempt = 1.0, title = title, workflowId = workflow.hashCode().toDouble(),
      workflowName = workflow, workflowPath = ".github/workflows/${workflow.lowercase()}.yml", event = event, branch = branch,
      headSha = "a1b2c3d$id", status = status, actor = actor, createdAt = ago(minutesAgo), updatedAt = ago(minutesAgo - took),
      startedAt = if (status == CiStatus.queued) null else ago(minutesAgo), url = "https://github.com/acme/luma/actions/runs/$id",
    )

  val runs = listOf(
    run(12, "feat(checkout): apple pay on the web", "CI", CiStatus.inProgress, 3, 3, branch = "feature/apple-pay", event = "pull_request"),
    run(11, "Nightly release", "Release", CiStatus.queued, 1, 0, event = "schedule", actor = "github-actions"),
    run(10, "fix(auth): refresh tokens before they lapse", "CI", CiStatus.failure, 22, 6, branch = "fix/token-refresh", event = "pull_request"),
    run(9, "Merge pull request #212 from acme/feature/search", "CI", CiStatus.success, 64, 7),
    run(8, "Merge pull request #212 from acme/feature/search", "Deploy", CiStatus.success, 64, 4),
    run(7, "chore: bump vite to 7.1", "CI", CiStatus.cancelled, 120, 2, branch = "renovate/vite-7.x", actor = "renovate[bot]"),
    run(6, "Deploy preview", "Deploy", CiStatus.skipped, 180, 0, branch = "feature/search", event = "workflow_dispatch"),
    run(5, "feat(search): fuzzy match on titles", "CI", CiStatus.success, 240, 8, branch = "feature/search", event = "pull_request", actor = "mira"),
    run(4, "docs: the onboarding guide", "CI", CiStatus.success, 400, 5, branch = "docs/onboarding", actor = "mira"),
    run(3, "Nightly release", "Release", CiStatus.success, 1440, 12, event = "schedule", actor = "github-actions"),
    run(2, "refactor(cart): one store for line items", "CI", CiStatus.failure, 1500, 9, branch = "refactor/cart", event = "pull_request", actor = "sam"),
    run(1, "Labeler", "Triage", CiStatus.neutral, 1600, 1, event = "pull_request_target", actor = "sam"),
  )

  private fun step(n: Int, name: String, status: CiStatus, start: Long? = null, took: Long = 0) =
    CiStep(n.toDouble(), name, status, start?.let(::ago), if (start != null && status != CiStatus.inProgress) ago(start - took) else null)

  private fun job(id: Int, name: String, status: CiStatus, start: Long?, took: Long, steps: List<CiStep>) = CiJob(
    id = (31_000_000_000L + id).toDouble(), runId = runs[0].id, name = name, status = status, startedAt = start?.let(::ago),
    completedAt = if (start != null && status != CiStatus.inProgress && status != CiStatus.queued) ago(start - took) else null, steps = steps,
    url = "https://github.com/acme/luma/actions/runs/12/job/$id",
  )

  /** The running run: lint done, tests mid-way, the e2e matrix still waiting. */
  val runningJobs = listOf(
    job(1, "lint", CiStatus.success, 3, 1, listOf(step(1, "Set up job", CiStatus.success, 3), step(2, "Run actions/checkout@v4", CiStatus.success, 3), step(3, "pnpm lint", CiStatus.success, 3, 1))),
    job(2, "test (node 24)", CiStatus.inProgress, 3, 0, listOf(
      step(1, "Set up job", CiStatus.success, 3), step(2, "Run actions/checkout@v4", CiStatus.success, 3),
      step(3, "pnpm install", CiStatus.success, 3, 1), step(4, "pnpm test", CiStatus.inProgress, 2), step(5, "Upload coverage", CiStatus.queued),
    )),
    job(3, "e2e (chromium)", CiStatus.queued, null, 0, emptyList()),
  )

  val failedJob = job(4, "test (node 24)", CiStatus.failure, 22, 6, listOf(
    step(1, "Set up job", CiStatus.success, 22), step(2, "pnpm install", CiStatus.success, 22, 1),
    step(3, "pnpm test", CiStatus.failure, 21, 5), step(4, "Upload coverage", CiStatus.skipped),
  ))

  val annotations = listOf(
    CiAnnotation(CiAnnotationLevel.failure, "auth › refresh › renews a token about to lapse", "Expected 200, received 401", "src/auth/refresh.test.ts", 48.0),
    CiAnnotation(CiAnnotationLevel.failure, null, "Process completed with exit code 1."),
    CiAnnotation(CiAnnotationLevel.warning, null, "Node.js 20 actions are deprecated. Update actions/setup-node to v5.", ".github/workflows/ci.yml", 21.0),
  )

  val artifacts = listOf(
    CiArtifact(1.0, "playwright-report", 4_812_331.0, false, ago(20), ago(-60 * 24 * 30)),
    CiArtifact(2.0, "coverage", 512_400.0, false, ago(20)),
    CiArtifact(3.0, "web-build", 48_210_009.0, true, ago(60 * 24 * 95)),
  )

  /** Every input type GitHub's `workflow_dispatch` knows. */
  val dispatchForm = CiDispatchForm(
    dispatchable = true,
    inputs = listOf(
      CiDispatchInput("version", "The tag to cut, e.g. v1.4.0", true, "", CiDispatchInputType.string, emptyList()),
      CiDispatchInput("bump", "Which part of the version moves", true, "minor", CiDispatchInputType.choice, listOf("patch", "minor", "major")),
      CiDispatchInput("dry_run", "Build everything but publish nothing", false, "true", CiDispatchInputType.boolean, emptyList()),
      CiDispatchInput("shards", "Test shards to split across", false, "4", CiDispatchInputType.number, emptyList()),
      CiDispatchInput("environment", "Where it deploys", false, "staging", CiDispatchInputType.environment, emptyList()),
    ),
    unreadable = false,
  )

  val workflowFile = """
    name: Release
    on:
      workflow_dispatch:
        inputs:
          version:
            description: The tag to cut, e.g. v1.4.0
            required: true
          bump:
            type: choice
            options: [patch, minor, major]
            default: minor
          dry_run:
            type: boolean
            default: true
    jobs:
      release:
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v4
          - run: pnpm install --frozen-lockfile
          - run: pnpm release --bump ${'$'}{{ inputs.bump }}
  """.trimIndent()

  /** Thousands of lines of a test run, timestamps and markers as GitHub sends them. */
  val log: String = buildString {
    val stamp = "2026-12-09T14:02:11.1234567Z "
    appendLine("$stamp##[group]Run pnpm test")
    appendLine("${stamp}pnpm test")
    appendLine("$stamp##[endgroup]")
    appendLine("$stamp[command]/usr/local/bin/pnpm vitest run")
    for (i in 1..1800) appendLine("$stamp ✓ src/feature${i % 40}/case$i.test.ts (${i % 9 + 1} tests) ${i % 300}ms")
    appendLine("$stamp FAIL src/auth/refresh.test.ts > auth › refresh › renews a token about to lapse")
    appendLine("${stamp}AssertionError: expected 401 to be 200")
    appendLine("$stamp##[warning]Node.js 20 actions are deprecated.")
    appendLine("$stamp##[error]Process completed with exit code 1.")
  }
}

@Composable
internal fun ActionsGalleryPage() {
  Story("Workflow runs") {
    ListSection(header = "Runs · ${CiFixtures.runs.size}") {
      for ((i, run) in CiFixtures.runs.withIndex()) CiRunRow(run, selected = i == 2) {}
    }
  }
  Story("Runs, compact (desktop)") {
    Card { for (run in CiFixtures.runs.take(4)) CiRunRow(run, compact = true) {} }
  }
  Story("Running run, live steps") {
    CiStatusBadge(CiStatus.inProgress)
    Card {
      for (job in CiFixtures.runningJobs) {
        CiJobRow(job) {}
        for (step in job.steps) CiStepRow(step)
      }
    }
  }
  Story("Failed job with annotations") {
    CiStatusBadge(CiStatus.failure)
    Card {
      CiJobRow(CiFixtures.failedJob) {}
      for (step in CiFixtures.failedJob.steps) CiStepRow(step)
    }
    Card { for (annotation in CiFixtures.annotations) CiAnnotationRow(annotation) }
  }
  Story("Queued") {
    CiStatusBadge(CiStatus.queued)
    CiRunRow(CiFixtures.runs[1]) {}
  }
  Story("Artifacts") {
    Card {
      CiArtifactRow(CiFixtures.artifacts[0], onDownload = {})
      CiArtifactRow(CiFixtures.artifacts[1], busy = true, onDownload = {})
      CiArtifactRow(CiFixtures.artifacts[2], onDownload = {})
    }
  }
  Story("Run workflow form") {
    var values by remember { mutableStateOf(CiDispatchValues.of(CiFixtures.dispatchForm)) }
    CiDispatchFormView(CiFixtures.dispatchForm, values, { values = it }, problems = values.problems(CiFixtures.dispatchForm))
  }
  Story("Run workflow form, unreadable") {
    CiDispatchFormView(CiDispatchForm(true, emptyList(), unreadable = true), CiDispatchValues(emptyMap()), {})
  }
  Story("Run workflow at any branch or tag") {
    var ref by remember { mutableStateOf("feature/apple-pay") }
    CiRefField(ref, { ref = it }, listOf("feature/apple-pay", "main", "fix/token-refresh", "renovate/vite-7.x"))
  }
  Story("Workflow file at a run's commit") {
    CiWorkflowFileHeader(".github/workflows/release.yml", "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678")
    CodeView(CiFixtures.workflowFile, SyntaxLanguage.detect(".github/workflows/release.yml", null), Modifier.height(320.dp))
  }
  Story("Job log, truncated") {
    CiLogView(CiLog.lines(CiFixtures.log), truncated = true, modifier = Modifier.height(360.dp))
  }
}
