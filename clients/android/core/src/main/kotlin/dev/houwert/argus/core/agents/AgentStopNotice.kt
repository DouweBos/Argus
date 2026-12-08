package dev.houwert.argus.core.agents

import dev.houwert.argus.kit.protocol.generated.AgentStopReason
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus

/** Why a stopped agent's tab says it went away and whether it can pick up again; the Apple and web clients use the same strings. */
data class AgentStopNotice(
  /** Null when the host didn't say. */
  val reason: AgentStopReason?,
  val title: String,
  val detail: String?,
  /** Its conversation started, so `agents.resume` can bring it back. */
  val canResume: Boolean,
) {
  companion object {
    const val CANNOT_RESUME_DETAIL =
      "It stopped before its conversation started, so it can't be resumed. Start a new agent in this session instead."

    const val DISK_FULL_CANNOT_RESUME_DETAIL =
      "This computer ran out of disk space before the agent's conversation started. Free up some space, then start a new agent in this session."

    private val copy = mapOf(
      AgentStopReason.diskFull to ("The disk is full" to
        "The agent stopped because this computer ran out of disk space. Free up some space, then resume."),
      AgentStopReason.usageLimit to ("Usage limit reached" to "The agent stopped at its plan's usage limit. Resume once it resets."),
      AgentStopReason.auth to ("Signed out of Claude" to
        "The agent stopped because its Claude account needs signing in again. Sign in from Settings, then resume."),
      AgentStopReason.killed to ("The agent was killed" to "Its process was ended from outside Argus."),
      AgentStopReason.crashed to ("The agent crashed" to "Its process exited with an error."),
      AgentStopReason.exited to ("The agent exited" to "Its process ended on its own."),
    )

    /** Null while the agent is alive (running, idle, waiting on the user). A reason this client doesn't know reads as none. */
    fun of(agent: RemoteAgentStatus): AgentStopNotice? {
      if (agent.status != RemoteAgentStatusStatus.stopped && agent.status != RemoteAgentStatusStatus.error) return null
      val known = agent.stopReason?.let(copy::get)
      val canResume = agent.runnerSessionId != null
      val title = known?.first ?: if (agent.status == RemoteAgentStatusStatus.error) "The agent stopped with an error" else "The agent stopped"
      return AgentStopNotice(agent.stopReason, title, when {
          canResume -> known?.second
          agent.stopReason == AgentStopReason.diskFull -> DISK_FULL_CANNOT_RESUME_DETAIL
          else -> CANNOT_RESUME_DETAIL
        }, canResume)
    }
  }
}
