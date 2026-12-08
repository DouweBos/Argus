package dev.houwert.argus.core.agents

import dev.houwert.argus.kit.protocol.generated.AgentStopReason
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import org.junit.Test

class AgentStopNoticeTest {
  private fun agent(status: RemoteAgentStatusStatus, reason: String? = null, ref: String? = "cli-1") =
    RemoteAgentStatus(agentId = "a", sessionId = "s", status = status, runnerSessionId = ref, stopReason = reason?.let(::AgentStopReason))

  @Test fun aLiveAgentHasNone() {
    assertNull(AgentStopNotice.of(agent(RemoteAgentStatusStatus.running)))
    assertNull(AgentStopNotice.of(agent(RemoteAgentStatusStatus.idle)))
  }

  @Test fun aFullDiskThatCantResumeStillSaysToFreeSpace() {
    val disk = AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "disk_full", ref = null))!!
    assertEquals(AgentStopNotice.DISK_FULL_CANNOT_RESUME_DETAIL, disk.detail)
    assertFalse(disk.canResume)
  }

  @Test fun eachReasonHasItsTitleAndDetail() {
    val disk = AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "disk_full"))!!
    assertEquals("The disk is full", disk.title)
    assertEquals("The agent stopped because this computer ran out of disk space. Free up some space, then resume.", disk.detail)
    assertTrue(disk.canResume)
    assertEquals("Usage limit reached", AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "usage_limit"))?.title)
    assertEquals("Signed out of Claude", AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "auth"))?.title)
    assertEquals("The agent was killed", AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "killed"))?.title)
    assertEquals("Its process exited with an error.", AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "crashed"))?.detail)
    assertEquals("The agent exited", AgentStopNotice.of(agent(RemoteAgentStatusStatus.stopped, "exited"))?.title)
  }

  @Test fun noReasonOrAnUnknownOneFallsBackOnTheStatus() {
    val error = AgentStopNotice.of(agent(RemoteAgentStatusStatus.error))!!
    assertEquals("The agent stopped with an error", error.title)
    assertNull(error.detail)
    assertEquals("The agent stopped", AgentStopNotice.of(agent(RemoteAgentStatusStatus.stopped, "someday"))?.title)
  }

  @Test fun withoutAConversationItCantResume() {
    val notice = AgentStopNotice.of(agent(RemoteAgentStatusStatus.error, "crashed", ref = null))!!
    assertFalse(notice.canResume)
    assertEquals("The agent crashed", notice.title)
    assertEquals(AgentStopNotice.CANNOT_RESUME_DETAIL, notice.detail)
  }
}
