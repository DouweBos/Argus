package dev.houwert.argus.app.gallery

import dev.houwert.argus.kit.protocol.generated.CiCardRow
import dev.houwert.argus.kit.protocol.generated.CiChecksCard
import dev.houwert.argus.kit.protocol.generated.CiStatus
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCheck
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestComment
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommentKind
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommit
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestInlineComment
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestLink
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestLinkedIssue
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestLinkedIssueSource
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestPerson
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestReaction
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestReviewer
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestTextBlock
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestTextBlockKind
import java.time.Instant

enum class PullRequestScenario(val number: Int) { DraftConflicts(482), Approved(479), Merged(470), NoDescription(488), Bypass(491) }

/**
 * One pull request in full, as the host bakes it for the phone: a draft with conflicts and pending
 * checks, an approved green one, a merged one, and one with no description. A port of the Mac's `GalleryFixtures+PullRequestDetail`.
 */
object PullRequestGalleryFixtures {
  const val REPO = "acme/luma"
  private const val VIEWER = "maya-chen"

  fun replies(scenario: PullRequestScenario): Map<String, Any> = mapOf(
    Methods.GithubPullRequest.name to MethodsTypes.GithubPullRequestResult(detail(scenario)),
    Methods.GithubPullRequestDiff.name to MethodsTypes.GithubPullRequestDiffResult(DIFF),
    Methods.GithubPullRequestViewedFiles.name to MethodsTypes.GithubPullRequestViewedFilesResult(emptyList()),
    Methods.GithubMarkPullRequestVisited.name to MethodsTypes.GithubMarkPullRequestVisitedResult(true),
  )

  /** The stories' clock, so "Started 7 minutes ago" reads the same every render. */
  val CHECKS_NOW: Instant = Instant.parse("2026-12-16T12:00:00Z")

  /**
   * #482's head commit as the live checks read has it: 2 failing, 2 in progress, 6 skipped, 12 passed,
   * as GitHub's merge box in the spec; the run opens in the project's root session.
   */
  fun checksReplies(): Map<String, Any> = replies(PullRequestScenario.DraftConflicts) + mapOf(
    Methods.ActionsChecksCard.name to MethodsTypes.ActionsChecksCardResult(
      CiChecksCard(REPO, 482.0, "d5e1b77", checkRows(), sessionId = "gallery-root"),
    ),
  )

  private fun checkRows(): List<CiCardRow> {
    var job = 700.0
    fun row(workflow: String?, name: String, status: CiStatus, started: Long?, took: Long?, event: String? = "pull_request", description: String? = null): CiCardRow {
      val start = started?.let { CHECKS_NOW.minusSeconds(it * 60) }
      val actions = workflow != null
      job += 1
      return CiCardRow(
        id = "job:$job", name = name, status = status, startedAt = start?.toString(),
        completedAt = took?.let { start?.plusSeconds(it) }?.toString(),
        runId = if (actions) 9_120_334_501.0 else null, jobId = if (actions) job else null,
        url = if (actions) null else "https://vercel.example/acme/luma/482", description = description,
        workflow = workflow, event = if (actions) event else null,
      )
    }
    val skipped = listOf("Release / Publish", "Release / Notarize", "Docs / Deploy", "Nightly / Benchmarks", "Nightly / Soak", "Snapshot / Publish")
      .map { val (w, n) = it.split(" / "); row(w, n, CiStatus.skipped, 7, 0) }
    val passed = listOf(
      "CI" to "lint", "CI" to "build (macos-15)", "CI" to "build (ubuntu-24)", "CI" to "unit (node 24)", "CI" to "unit (node 22)",
      "CI" to "swift (ArgusKit)", "CI" to "swift (ArgusCore)", "CI" to "android (core)", "CI" to "android (ui)", "CI" to "protocol",
      "CodeQL" to "analyze (javascript)",
    ).map { (w, n) -> row(w, n, CiStatus.success, 9, 75) } +
      row(null, "Vercel", CiStatus.success, 9, 50, description = "Deployment has completed")
    return listOf(
      row("CI", "test (node 24)", CiStatus.failure, 9, 125),
      row("CI", "e2e (chromium)", CiStatus.failure, 8, 302),
      row("CI", "typecheck", CiStatus.inProgress, 7, null, description = "This check has started"),
      row("CI", "e2e (webkit)", CiStatus.queued, null, null),
    ) + skipped + passed
  }

  fun detail(scenario: PullRequestScenario): RemotePullRequestDetail = when (scenario) {
    PullRequestScenario.DraftConflicts -> pr(
      482, "Pick a merge strategy per project", draft = true, mergeable = "CONFLICTING",
      head = "argus/merge-strategy-per-project", author = VIEWER, createdDays = 6.0, lastVisitDays = 1.2, editedBy = VIEWER,
      blocks = listOf(
        md(
          "Stacked on ${pill(478, "Move the merge flow into the session service", "open")}. Fixes [LUM-212 Merge strategy per project](argus://issues/LUM-212) " +
            "and ${issuePill(463, "Merge sheet ignores the project's hooks", "open")}. Ports [!57 Merge strategy setting](argus://pull-requests/acme/platform/luma-server/57?state=merged) from the server's GitLab.",
        ),
        md(
          "Sessions merge with the project's chosen strategy instead of always making a merge commit.\n\n" +
            "- **Squash** by default, so a session lands as one commit\n- Rebase and merge commits stay available in Project Settings\n" +
            "- Hooks still run before the merge, so a failing check stops it\n\n" +
            "- [x] Strategy picker in Project Settings\n- [ ] Migrate projects that set `mergeCommit` by hand",
        ),
        details(
          "Test plan",
          "1. Set the strategy to **Rebase** in Project Settings\n2. Merge a session with three commits\n3. `git log --oneline main` shows all three, no merge commit",
        ),
      ),
      reactions = listOf(reaction("THUMBS_UP", 2, true), reaction("ROCKET", 1, false)),
      decision = "REVIEW_REQUIRED",
      reviewers = listOf("jonas-weber" to "COMMENTED", "priya-raman" to "REQUESTED"),
      assignees = listOf(VIEWER), labels = listOf("enhancement", "sessions"),
      linked = listOf(linear("LUM-212", "Merge strategy per project")),
      stackedOn = listOf(link(478, "Move the merge flow into the session service", "OPEN", false)),
      stackedBy = listOf(link(486, "Remember the strategy per session", "OPEN", true)),
      checks = listOf(
        check("build (macos-15)", "completed", "success", true), check("lint", "completed", "success", false),
        check("test (node 24)", "in_progress", null, true), check("e2e (chromium)", "queued", null, true),
        check("typecheck", "in_progress", null, true),
      ),
      comments = listOf(
        comment(482, "c1", "linear", 5.9, "[LUM-212 Merge strategy per project](argus://issues/LUM-212)"),
        comment(
          482, "c2", "jonas-weber", 3.0,
          "Squash as the default is right, and it settles ${issuePill(455, "Squash drops co-authors", "closed")}. One thing: the merge sheet still says *Merge commit* when the project picked squash.",
          review = "COMMENTED", reactions = listOf(reaction("EYES", 1, false)),
          inline = listOf(Triple("src/session/merge.ts", 42, "This falls back to a merge commit when the setting is missing; should it be squash?")),
        ),
        comment(482, "c3", VIEWER, 2.0, "/snapshot"),
        comment(482, "c4", "argus-bot", 1.99, "Snapshot published: `0.74.0-snapshot.482.1`"),
        comment(482, "c5", VIEWER, 0.6, "Fixed the sheet's label in ${pill(484, "Show the project's strategy in the merge sheet", "merged")}. /snapshot"),
        comment(482, "c6", "argus-bot", 0.59, "Snapshot published: `0.74.0-snapshot.482.2`", reactions = listOf(reaction("HOORAY", 1, true))),
      ),
      commits = listOf(
        commit("a1c9e04", "Add a merge strategy to project settings", VIEWER, 5.8),
        commit("b72f310", "Squash by default", VIEWER, 5.7),
        commit("c03d8a1", "Read the strategy in the merge sheet", VIEWER, 0.8),
        commit("d5e1b77", "Migrate hand-set mergeCommit projects", VIEWER, 0.3),
      ),
      unresolved = 1, additions = 412, deletions = 96,
    )
    PullRequestScenario.Approved -> pr(
      479, "Debounce terminal resize events while the window drags", head = "fix/terminal-resize-flicker",
      author = "jonas-weber", createdDays = 2.0, lastVisitDays = 0.2, editedBy = null,
      blocks = listOf(
        md(
          "Dragging the window resized every terminal on each frame, so long outputs flickered and reflowed.\n\n" +
            "Resizes now wait 80 ms after the last one. Closes ${issuePill(471, "Terminal flickers while resizing", "open")}.",
        ),
      ),
      reactions = listOf(reaction("HEART", 1, false)), decision = "APPROVED",
      reviewers = listOf(VIEWER to "APPROVED", "sam-okafor" to "APPROVED"),
      assignees = listOf("jonas-weber"), labels = listOf("bug", "terminal"),
      linked = listOf(github(471, "Terminal flickers while resizing")),
      checks = listOf(
        check("build (macos-15)", "completed", "success", true), check("lint", "completed", "success", true),
        check("test (node 24)", "completed", "success", true), check("e2e (chromium)", "completed", "success", false),
      ),
      comments = listOf(
        comment(479, "a1", VIEWER, 1.0, "Tried it on a 4K display: no flicker at all.", review = "APPROVED", reactions = listOf(reaction("THUMBS_UP", 1, false))),
        comment(479, "a2", "sam-okafor", 0.4, "", review = "APPROVED"),
      ),
      commits = listOf(
        commit("e91a2c3", "Debounce resize while dragging", "jonas-weber", 1.9),
        commit("f40b9d2", "Flush the last size on mouse up", "jonas-weber", 0.5),
      ),
      additions = 38, deletions = 12,
      // Someone else's: no Edit.
      viewerCanEdit = false,
    )
    PullRequestScenario.Merged -> pr(
      470, "Move the diff parser into its own module", state = "MERGED", merged = true,
      head = "argus/move-the-diff-parser", author = "argus-agent", createdDays = 9.0, lastVisitDays = null, editedBy = null,
      blocks = listOf(md("The diff parser moves to `@argus/diff` with its tests, so the web client can use it too.")),
      decision = "APPROVED", reviewers = listOf(VIEWER to "APPROVED"),
      checks = listOf(check("build (macos-15)", "completed", "success", true), check("test (node 24)", "completed", "success", true)),
      comments = listOf(comment(470, "m1", VIEWER, 8.0, "Nice and contained.", review = "APPROVED")),
      commits = listOf(commit("0aa13f9", "Move the diff parser into packages/diff", "argus-agent", 8.5)),
      additions = 640, deletions = 602, viewerCanEdit = false,
    )
    PullRequestScenario.NoDescription -> pr(
      488, "Bump the bundled Node to 24.4", head = "chore/node-24-4", author = VIEWER, createdDays = 0.3, lastVisitDays = null,
      editedBy = null, blocks = emptyList(), decision = "REVIEW_REQUIRED", reviewers = listOf("jonas-weber" to "REQUESTED"),
      assignees = listOf(VIEWER), labels = listOf("dependencies"),
      checks = listOf(check("build (macos-15)", "completed", "success", true), check("test (node 24)", "in_progress", null, true)),
      comments = emptyList(), commits = listOf(commit("7c2e0d4", "Bump the bundled Node to 24.4", VIEWER, 0.3)),
      additions = 3, deletions = 3,
    )
    PullRequestScenario.Bypass -> pr(
      491, "Hotfix the release feed URL", head = "fix/release-feed-url", author = VIEWER, createdDays = 0.1, lastVisitDays = null,
      editedBy = null, blocks = listOf(md("The update feed moved; installed apps can't find new releases until this ships.")),
      decision = "REVIEW_REQUIRED", reviewers = listOf("jonas-weber" to "REQUESTED"),
      assignees = listOf(VIEWER), labels = listOf("bug", "release"),
      checks = listOf(
        check("build (macos-15)", "completed", "success", true), check("lint", "completed", "success", true),
        check("e2e (chromium)", "completed", "failure", true), check("test (node 24)", "in_progress", null, true),
      ),
      comments = emptyList(), commits = listOf(commit("b81f3e2", "Point the release feed at the new host", VIEWER, 0.1)),
      additions = 2, deletions = 2, viewerCanBypass = true,
    )
  }

  private fun pr(
    number: Int,
    title: String,
    state: String = "OPEN",
    draft: Boolean = false,
    merged: Boolean = false,
    mergeable: String = "MERGEABLE",
    head: String,
    author: String,
    createdDays: Double,
    lastVisitDays: Double?,
    editedBy: String?,
    blocks: List<RemotePullRequestTextBlock>,
    reactions: List<RemotePullRequestReaction> = emptyList(),
    decision: String?,
    reviewers: List<Pair<String, String>>,
    assignees: List<String> = emptyList(),
    labels: List<String> = emptyList(),
    linked: List<RemotePullRequestLinkedIssue> = emptyList(),
    stackedOn: List<RemotePullRequestLink> = emptyList(),
    stackedBy: List<RemotePullRequestLink> = emptyList(),
    checks: List<RemotePullRequestCheck>,
    comments: List<RemotePullRequestComment>,
    commits: List<RemotePullRequestCommit>,
    unresolved: Int = 0,
    additions: Int,
    deletions: Int,
    viewerCanEdit: Boolean = true,
    viewerCanBypass: Boolean = false,
  ) = RemotePullRequestDetail(
    number = number.toDouble(), title = title, repo = REPO, url = "https://github.com/$REPO/pull/$number", author = author,
    body = blocks.joinToString("\n\n") { it.markdown }, state = state, isDraft = draft, merged = merged, mergeable = mergeable,
    headRef = head, baseRef = "main", headSha = commits.lastOrNull()?.oid,
    additions = additions.toDouble(), deletions = deletions.toDouble(), changedFiles = 4.0,
    checks = checks, comments = comments, nodeId = "PR_$number", createdAt = ago(createdDays),
    bodyBlocks = blocks, reactions = reactions, lastEditedBy = editedBy, lastEditedAt = editedBy?.let { ago(0.7) },
    viewerLogin = VIEWER, viewerCanEdit = viewerCanEdit, viewerCanBypass = viewerCanBypass, reviewDecision = decision,
    reviewers = reviewers.map { (login, state) -> RemotePullRequestReviewer(login, null, state) },
    assignees = assignees.map { RemotePullRequestPerson(it) },
    participants = (listOf(author) + comments.mapNotNull { it.author }).distinct().map { RemotePullRequestPerson(it) },
    labels = labels, linkedIssues = linked, stackedOn = stackedOn, stackedBy = stackedBy, commits = commits,
    unresolvedThreads = unresolved.toDouble(), headRefExists = true, lastVisitedAt = lastVisitDays?.let(::ago),
    repoRoot = "/Users/dev/Projects/luma",
  )

  private fun ago(days: Double): String = Instant.now().minusSeconds((days * 86_400).toLong()).toString()

  private fun md(text: String) = RemotePullRequestTextBlock(RemotePullRequestTextBlockKind.markdown, null, text)

  private fun details(summary: String, text: String) = RemotePullRequestTextBlock(RemotePullRequestTextBlockKind.details, summary, text)

  private fun pill(number: Int, title: String, state: String) = "[#$number $title](argus://pull-requests/$REPO/$number?state=$state)"

  /** A `#123` that is an issue on the code host, as the host links it: opens in the browser. */
  private fun issuePill(number: Int, title: String, state: String) =
    "[#$number $title](argus://external/issue?url=https%3A%2F%2Fgithub.com%2Facme%2Fluma%2Fissues%2F$number&state=$state)"

  private fun reaction(content: String, count: Int, mine: Boolean) = RemotePullRequestReaction(content, count.toDouble(), mine)

  private fun link(number: Int, title: String, state: String, draft: Boolean) =
    RemotePullRequestLink(number.toDouble(), title, state, draft, "https://github.com/$REPO/pull/$number", REPO)

  private fun linear(id: String, title: String) =
    RemotePullRequestLinkedIssue(RemotePullRequestLinkedIssueSource.linear, id, title, "https://linear.app/acme/issue/$id", "argus://issues/$id")

  private fun github(number: Int, title: String) =
    RemotePullRequestLinkedIssue(RemotePullRequestLinkedIssueSource.github, "#$number", title, "https://github.com/$REPO/issues/$number", null)

  private fun check(name: String, status: String, conclusion: String?, required: Boolean) =
    RemotePullRequestCheck(name, status, conclusion, required, "https://github.com/$REPO/actions/runs/1")

  private fun comment(
    number: Int,
    id: String,
    author: String,
    days: Double,
    body: String,
    review: String? = null,
    reactions: List<RemotePullRequestReaction> = emptyList(),
    inline: List<Triple<String, Int, String>> = emptyList(),
  ): RemotePullRequestComment {
    val url = "https://github.com/$REPO/pull/$number#$id"
    val prAuthor = when (number) { 482 -> VIEWER; 479 -> "jonas-weber"; else -> "argus-agent" }
    return RemotePullRequestComment(
      id = id, author = author, body = body, createdAt = ago(days),
      kind = if (review == null) RemotePullRequestCommentKind.issue else RemotePullRequestCommentKind.review,
      reviewState = review, url = url, bodyBlocks = if (body.isEmpty()) emptyList() else listOf(md(body)), reactions = reactions,
      isAuthor = author == prAuthor,
      inlineComments = inline.mapIndexed { i, (path, line, text) ->
        RemotePullRequestInlineComment("$id-$i", path, line.toDouble(), text, "$url-$i", isResolved = false)
      },
    )
  }

  private fun commit(sha: String, subject: String, author: String, days: Double) =
    RemotePullRequestCommit("${sha}0000000000000000000000000000000", sha, subject, author, null, ago(days), "https://github.com/$REPO/commit/$sha")

  private val DIFF = listOf(
    "diff --git a/src/session/merge.ts b/src/session/merge.ts",
    "--- a/src/session/merge.ts",
    "+++ b/src/session/merge.ts",
    "@@ -38,7 +38,8 @@ export async function merge(session: Session) {",
    "   const repo = await openRepo(session.repoRoot)",
    "-  await git.merge(repo, session.branch, { strategy: 'merge' })",
    "+  const how = projectSettings(repo).mergeStrategy ?? 'squash'",
    "+  await git.merge(repo, session.branch, { strategy: how })",
    "   return repo",
    "diff --git a/README.md b/README.md",
    "--- a/README.md",
    "+++ b/README.md",
    "@@ -1,2 +1,4 @@",
    " # Luma",
    " Run `pnpm dev`.",
    "+",
    "+Sessions merge with the project's strategy.",
    "",
  ).joinToString("\n")
}
