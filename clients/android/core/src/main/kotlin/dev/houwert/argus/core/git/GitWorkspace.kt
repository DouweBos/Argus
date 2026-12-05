package dev.houwert.argus.core.git

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.GitStatus
import dev.houwert.argus.kit.util.DiffFile
import dev.houwert.argus.kit.util.DiffHunk
import dev.houwert.argus.kit.util.DiffParser
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * One session's repository as the desktop git panel sees it, over the host's admin-tier git
 * commands: the working copy and its diffs, staging by file, hunk or line, and committing.
 * History, refs and conflicts are extensions in their own files.
 *
 * Single-threaded like [dev.houwert.argus.core.stores.HostStore]: call from the UI dispatcher.
 */
class GitWorkspace(val sessionId: String, private val backend: () -> HostBackend?) {
  private val _status = MutableStateFlow<GitStatus?>(null)
  /** Branch, upstream, ahead/behind and any merge or rebase in progress. */
  val status: StateFlow<GitStatus?> = _status.asStateFlow()

  private val _copy = MutableStateFlow(WorkingCopy.Empty)
  val copy: StateFlow<WorkingCopy> = _copy.asStateFlow()

  private val _unstaged = MutableStateFlow(emptyMap<String, DiffFile>())
  /** Working-tree diffs by path, untracked files included as additions. */
  val unstaged: StateFlow<Map<String, DiffFile>> = _unstaged.asStateFlow()

  private val _staged = MutableStateFlow(emptyMap<String, DiffFile>())
  val staged: StateFlow<Map<String, DiffFile>> = _staged.asStateFlow()

  private val _loaded = MutableStateFlow(false)
  val loaded: StateFlow<Boolean> = _loaded.asStateFlow()

  private val _failure = MutableStateFlow<GitFailure?>(null)
  /** The last action's failure, for the panel's banner; cleared by the next success or [dismissFailure]. */
  val failure: StateFlow<GitFailure?> = _failure.asStateFlow()

  /** Bumped after every change this workspace makes, so history and refs know to reload. */
  private val _generation = MutableStateFlow(0)
  val generation: StateFlow<Int> = _generation.asStateFlow()

  fun dismissFailure() {
    _failure.value = null
  }

  /** Status and every diff, in one pass. */
  suspend fun refresh() {
    val id = sessionId
    val status = call(Commands.GitStatus, CommandsTypes.GitStatusParams(id)) ?: return
    val short = call(Commands.GetSessionStatus, CommandsTypes.GetSessionStatusParams(id)) ?: return
    val unstaged = call(Commands.GetSessionDiff, CommandsTypes.GetSessionDiffParams(id)) ?: return
    val untracked = call(Commands.GetSessionUntrackedDiff, CommandsTypes.GetSessionUntrackedDiffParams(id)) ?: return
    val staged = call(Commands.GetSessionStagedDiff, CommandsTypes.GetSessionStagedDiffParams(id)) ?: return
    _status.value = status
    _copy.value = WorkingCopy.of(WorkingCopyStatus.parse(short))
    _unstaged.value = byPath(DiffParser.parse(unstaged) + DiffParser.parse(untracked))
    _staged.value = byPath(DiffParser.parse(staged))
    _loaded.value = true
  }

  /** The diff a row shows: its staged half or its working-tree half. */
  fun diff(path: String, staged: Boolean): DiffFile? = (if (staged) _staged else _unstaged).value[path]

  suspend fun stage(path: String) = act(Commands.StageFile, CommandsTypes.StageFileParams(sessionId, path))

  suspend fun unstage(path: String) = act(Commands.UnstageFile, CommandsTypes.UnstageFileParams(sessionId, path))

  suspend fun stageAll() = act(Commands.StageAll, CommandsTypes.StageAllParams(sessionId))

  suspend fun unstageAll() = act(Commands.UnstageAll, CommandsTypes.UnstageAllParams(sessionId))

  /** Throws away the working-tree change to [path]; an untracked file is deleted. */
  suspend fun discard(path: String) = act(Commands.GitDiscardFile, CommandsTypes.GitDiscardFileParams(sessionId, path))

  suspend fun stageHunk(file: DiffFile, hunk: DiffHunk) =
    act(Commands.StageHunk, CommandsTypes.StageHunkParams(sessionId, PatchBuilder.hunk(file, hunk)))

  suspend fun unstageHunk(file: DiffFile, hunk: DiffHunk) =
    act(Commands.UnstageHunk, CommandsTypes.UnstageHunkParams(sessionId, PatchBuilder.hunk(file, hunk)))

  /** Discards a working-tree hunk, or with [staged] one from the index and the tree both. */
  suspend fun discardHunk(file: DiffFile, hunk: DiffHunk, staged: Boolean) =
    act(Commands.DiscardHunk, CommandsTypes.DiscardHunkParams(sessionId, PatchBuilder.hunk(file, hunk), staged))

  suspend fun stageLines(file: DiffFile, hunk: DiffHunk, lineIds: Set<Int>): Boolean {
    val patch = PatchBuilder.lines(file, hunk, lineIds, PatchBuilder.Direction.Forward) ?: return false
    return act(Commands.StageHunk, CommandsTypes.StageHunkParams(sessionId, patch))
  }

  suspend fun unstageLines(file: DiffFile, hunk: DiffHunk, lineIds: Set<Int>): Boolean {
    val patch = PatchBuilder.lines(file, hunk, lineIds, PatchBuilder.Direction.Reverse) ?: return false
    return act(Commands.UnstageHunk, CommandsTypes.UnstageHunkParams(sessionId, patch))
  }

  /** Discards the selected working-tree lines; the host reverse-applies the patch. */
  suspend fun discardLines(file: DiffFile, hunk: DiffHunk, lineIds: Set<Int>): Boolean {
    val patch = PatchBuilder.lines(file, hunk, lineIds, PatchBuilder.Direction.Reverse) ?: return false
    return act(
      Commands.GitDiscardLines,
      CommandsTypes.GitDiscardLinesParams(sessionId, file.displayPath, hunkPatch = patch),
    )
  }

  /** Commits what's staged; returns git's summary, or null on failure (see [failure]). */
  suspend fun commit(message: String, amend: Boolean = false): String? {
    if (message.isBlank() && !amend) return null
    val out = call(Commands.GitCommit, CommandsTypes.GitCommitParams(sessionId, message.trim(), amend)) ?: return null
    changed()
    return out
  }

  /** The last commit's message, to prefill an amend. */
  suspend fun lastCommitMessage(): String? =
    call(Commands.GetLastCommitMessage, CommandsTypes.GetLastCommitMessageParams(sessionId))

  /** Runs a command that changes the repository, then reloads. */
  internal suspend fun <P, R> act(command: RemoteCommand<P, R>, params: P): Boolean {
    call(command, params) ?: return false
    changed()
    return true
  }

  internal suspend fun changed() {
    _generation.value += 1
    refresh()
  }

  /** A command's result, or null with [failure] set. */
  internal suspend fun <P, R> call(command: RemoteCommand<P, R>, params: P): R? {
    val live = backend() ?: return null
    return try {
      live.request(command, params).also { _failure.value = null }
    } catch (e: kotlin.coroutines.cancellation.CancellationException) {
      throw e
    } catch (e: Exception) {
      _failure.value = GitFailure.from(e) ?: GitFailure.classify(e.message ?: "", command.name)
      null
    }
  }

  private fun byPath(files: List<DiffFile>) = files.associateBy { it.displayPath }
}
