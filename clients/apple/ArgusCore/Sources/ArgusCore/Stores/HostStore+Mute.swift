import ArgusKit
import Foundation

/// Muting a session's or a project's notifications. Optimistic like a project's colour; the
/// `sessions.changed` / `projects.changed` refetch settles it. The host captures `notifications_muted`.
/// A nil `notificationsMuted` is an older computer that can't mute: the menu item hides.
extension HostStore {
  public func setSessionMuted(_ session: RemoteSession, muted: Bool) async {
    guard session.notificationsMuted != nil, session.notificationsMuted != muted else { return }
    updateSession(session) { $0.notificationsMuted = muted }
    guard let backend else { return }
    do {
      try await backend.request(
        .sessionsSetMuted,
        ArgusProtocol.MethodsTypes.SessionsSetMutedParams(sessionId: session.id, muted: muted),
        as: IgnoredResult.self)
    } catch {
      updateSession(session) { $0.notificationsMuted = !muted }
      report(error, scope: "session:set_muted")
    }
  }

  public func setProjectMuted(repoRoot: String, muted: Bool) async {
    guard let index = projects.firstIndex(where: { $0.repoRoot == repoRoot }),
      projects[index].notificationsMuted != nil, projects[index].notificationsMuted != muted
    else { return }
    projects[index].notificationsMuted = muted
    guard let backend else { return }
    do {
      try await backend.request(
        .projectsSetMuted, ArgusProtocol.MethodsTypes.ProjectsSetMutedParams(repoRoot: repoRoot, muted: muted),
        as: IgnoredResult.self)
    } catch {
      report(error, scope: "project:set_muted")
    }
    await refreshProjects()
  }

  /// The session wherever the store holds it: a project's list, the scratch pads or the adopted ones.
  private func updateSession(_ session: RemoteSession, _ change: (inout RemoteSession) -> Void) {
    if let index = sessionsByRepo[session.repoRoot]?.firstIndex(where: { $0.id == session.id }) {
      change(&sessionsByRepo[session.repoRoot]![index])
    }
    if let index = scratchPads.firstIndex(where: { $0.id == session.id }) { change(&scratchPads[index]) }
    if adoptedSessions[session.id] != nil { change(&adoptedSessions[session.id]!) }
  }
}
