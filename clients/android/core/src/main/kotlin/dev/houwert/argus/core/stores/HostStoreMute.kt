package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import kotlinx.coroutines.flow.update

// Muting a session's or a project's notifications. Optimistic; `sessions.changed` / `projects.changed` bring the host's word.

/** Null: an older host that can't mute, so the menu item hides. */
val RemoteSession.canMute: Boolean get() = notificationsMuted != null

suspend fun HostStore.setSessionMuted(sessionId: String, muted: Boolean) {
  val backend = backend ?: return
  patchSessionMuted(sessionId, muted)
  try {
    backend.request(Methods.SessionsSetMuted, MethodsTypes.SessionsSetMutedParams(sessionId, muted))
  } catch (e: Exception) {
    report(e, "session:set_muted")
    patchSessionMuted(sessionId, !muted)
  }
}

suspend fun HostStore.setProjectMuted(repoRoot: String, muted: Boolean) {
  val backend = backend ?: return
  _projects.update { list -> list.map { if (it.repoRoot == repoRoot) it.copy(notificationsMuted = muted) else it } }
  try {
    backend.request(Methods.ProjectsSetMuted, MethodsTypes.ProjectsSetMutedParams(repoRoot, muted))
  } catch (e: Exception) {
    report(e, "project:set_muted")
    refreshProjects()
  }
}

private fun HostStore.patchSessionMuted(sessionId: String, muted: Boolean) {
  fun patch(session: RemoteSession) = if (session.id == sessionId) session.copy(notificationsMuted = muted) else session
  _sessionsByRepo.update { byRepo -> byRepo.mapValues { (_, sessions) -> sessions.map(::patch) } }
  _scratchPads.update { it.map(::patch) }
}
