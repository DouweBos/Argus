package dev.houwert.argus.core.git

import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.EnrichedBranch
import dev.houwert.argus.kit.protocol.generated.GitRemoteBranch
import dev.houwert.argus.kit.protocol.generated.GitTag

/** The repository's local and remote branches and its tags, for the refs sidebar. */
data class GitRefs(val local: List<EnrichedBranch>, val remote: List<GitRemoteBranch>, val tags: List<GitTag>) {
  val current: EnrichedBranch? get() = local.firstOrNull { it.isCurrent }

  /** Remote branches with no local branch of the same name: the ones worth checking out. */
  val remoteOnly: List<GitRemoteBranch> get() {
    val names = local.mapTo(HashSet()) { it.name }
    return remote.filter { it.branchName != "HEAD" && it.branchName !in names }
  }

  companion object {
    val Empty = GitRefs(emptyList(), emptyList(), emptyList())

    /** A sensible branch name from what someone typed: spaces to dashes, no leading dashes or dots. */
    fun branchName(typed: String): String =
      typed.trim().replace(Regex("""[\s~^:?*\[\\]+"""), "-").trimStart('-', '.').trimEnd('/', '.')
  }
}

/** Outcome of deleting a branch: git refuses an unmerged one until it's forced. */
enum class DeleteOutcome { Deleted, Unmerged, Failed }

suspend fun GitWorkspace.refs(): GitRefs? {
  val local = call(Commands.GitListLocalBranches, CommandsTypes.GitListLocalBranchesParams(sessionId)) ?: return null
  val remote = call(Commands.GitListRemoteBranches, CommandsTypes.GitListRemoteBranchesParams(sessionId)) ?: emptyList()
  val tags = call(Commands.GitListTags, CommandsTypes.GitListTagsParams(sessionId)) ?: emptyList()
  return GitRefs(local, remote, tags)
}

/** Checks out a local branch, or a remote-only one by its short name so git sets up tracking. */
suspend fun GitWorkspace.checkout(branch: String): Boolean =
  act(Commands.GitCheckout, CommandsTypes.GitCheckoutParams(sessionId, branch))

suspend fun GitWorkspace.createBranch(name: String, startPoint: String? = null, checkout: Boolean = true): Boolean =
  act(Commands.GitCreateBranch, CommandsTypes.GitCreateBranchParams(sessionId, GitRefs.branchName(name), startPoint, checkout))

suspend fun GitWorkspace.deleteBranch(name: String, force: Boolean = false): DeleteOutcome {
  if (act(Commands.GitDeleteBranch, CommandsTypes.GitDeleteBranchParams(sessionId, name, force))) return DeleteOutcome.Deleted
  val unmerged = failure.value?.let { "not fully merged" in (it.details ?: it.message) } == true
  if (unmerged) dismissFailure()
  return if (unmerged) DeleteOutcome.Unmerged else DeleteOutcome.Failed
}

/** A tag at [ref] (HEAD by default); annotated when it has a [message]. */
suspend fun GitWorkspace.createTag(name: String, ref: String? = null, message: String? = null): Boolean =
  act(Commands.GitCreateTag, CommandsTypes.GitCreateTagParams(sessionId, name.trim(), ref, message?.takeIf { it.isNotBlank() }))

suspend fun GitWorkspace.deleteTag(name: String): Boolean = act(Commands.GitDeleteTag, CommandsTypes.GitDeleteTagParams(sessionId, name))
