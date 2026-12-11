import ArgusCore
import ArgusUI

/// Switching a session's checkout from outside the git panel: the start
/// composer and the context card list local branches and check one out.
extension DesktopModel {
  /// The repo's local branches; nil when they couldn't be read.
  func localBranches(repoRoot: String) async -> [String]? {
    guard let backend else { return nil }
    return try? await backend.request(ArgusProtocol.Commands.ListAllBranches.self, .init(repoRoot: repoRoot)).local
  }

  /// Through the git panel's checkout, so a dirty tree still asks to stash or discard. `stackLayer`: a layer
  /// of the session's own stack, which the host lets a worktree session check out too.
  func switchBranch(_ session: RemoteSession, to branch: String, stackLayer: Bool = false) async {
    guard branch != session.branch, let git = await git.open(session) else { return }
    await RefActions(workspace: git, session: session, model: self).checkout(branch, stackLayer: stackLayer)
    // Started outside the git panel: float its failure over the panel on screen.
    if git.failure != nil { gitNotice = GitNotice(sessionId: session.id) }
    await store.loadSessions(repoRoot: session.repoRoot)
    await store.loadGitStatus(sessionId: session.id)
  }
}
