package dev.houwert.argus.core.pullrequests

import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCheck
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestComment
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommentKind
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestCommit
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestDetail
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestInlineComment
import dev.houwert.argus.kit.protocol.generated.RemotePullRequestReviewer

internal fun prDetail(
  state: String = "OPEN",
  draft: Boolean = false,
  merged: Boolean = false,
  mergeable: String = "MERGEABLE",
  checks: List<RemotePullRequestCheck> = emptyList(),
  comments: List<RemotePullRequestComment> = emptyList(),
  commits: List<RemotePullRequestCommit>? = null,
  reviewDecision: String? = null,
  reviewers: List<RemotePullRequestReviewer>? = null,
  headRefExists: Boolean? = null,
  unresolvedThreads: Int? = null,
  viewer: String? = "me",
  viewerCanEdit: Boolean? = null,
  viewerCanBypass: Boolean? = null,
) = RemotePullRequestDetail(
  number = 7.0, title = "Fix", repo = "acme/web", url = "https://github.com/acme/web/pull/7", body = "",
  state = state, isDraft = draft, merged = merged, mergeable = mergeable, headRef = "fix", baseRef = "main",
  additions = 1.0, deletions = 1.0, changedFiles = 1.0, checks = checks, comments = comments, commits = commits,
  reviewDecision = reviewDecision, reviewers = reviewers, headRefExists = headRefExists,
  unresolvedThreads = unresolvedThreads?.toDouble(), viewerLogin = viewer, viewerCanEdit = viewerCanEdit,
  viewerCanBypass = viewerCanBypass,
)

internal fun check(conclusion: String? = null, status: String? = "completed", required: Boolean? = null) =
  RemotePullRequestCheck(name = "ci", status = status, conclusion = conclusion, required = required)

internal fun failing() = check("failure")
internal fun passing() = check("success")
internal fun pending(required: Boolean? = null) = check(null, "in_progress", required)

internal fun comment(id: String, at: String, author: String = "ada", review: Boolean = false, unresolved: Boolean = false) =
  RemotePullRequestComment(
    id = id, author = author, body = "hi", createdAt = at,
    kind = if (review) RemotePullRequestCommentKind.review else RemotePullRequestCommentKind.issue,
    inlineComments = if (review) listOf(RemotePullRequestInlineComment("i$id", "a.kt", 3.0, "nit", "https://x", isResolved = !unresolved)) else null,
  )

internal fun commit(oid: String, at: String) =
  RemotePullRequestCommit(oid = oid, shortOid = oid.take(7), subject = "c $oid", author = "ada", date = at, url = "https://x/$oid")
