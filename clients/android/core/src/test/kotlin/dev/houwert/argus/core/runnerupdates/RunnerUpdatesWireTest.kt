package dev.houwert.argus.core.runnerupdates

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.RunnerInstallMethod
import dev.houwert.argus.kit.protocol.generated.RunnerUpdate
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateStatus
import dev.houwert.argus.kit.protocol.generated.RunnerUpdateStep
import dev.houwert.argus.kit.protocol.generated.RunnerUpdatesState
import kotlin.test.assertEquals
import kotlin.test.assertNull
import org.junit.Test

class RunnerUpdatesWireTest {
  @Test fun anUpdatingRowIsReadWithItsStepAndAgents() {
    val state = ProtocolJson.json.decodeFromString(
      RunnerUpdatesState.serializer(),
      """{"updates":[{"runnerId":"claude","displayName":"Claude Code","icon":null,"installedVersion":"2.1.333","latestVersion":"2.1.340",
        "method":"native","status":"updating","step":"waiting","stepLabel":"Waiting for 1 agent to finish","stepIndex":0,"stepCount":3,
        "startedAt":1765000000000,"error":null,"busyAgents":1,"runningAgents":2}],"checkedAt":1764999990000,"checking":false}""",
    )
    val row = state.updates.single()
    assertEquals(RunnerUpdateStatus.updating, row.status)
    assertEquals(RunnerUpdateStep.waiting, row.step)
    assertEquals(RunnerInstallMethod.native, row.method)
    assertEquals(1L, row.busyAgents)
    assertEquals(2L, row.runningAgents)
    assertNull(row.icon)
  }

  @Test fun labelsReadAsTheCardShowsThem() {
    val row = RunnerUpdate(
      "codex", "Codex", null, "0.46.0", "0.48.1", RunnerInstallMethod.npm, RunnerUpdateStatus.updating,
      RunnerUpdateStep.installing, "Installing", 1, 3, 1_000.0, null, 0, 1,
    )
    assertEquals("1 agent update", RunnerUpdatesModel.title(listOf(row)))
    assertEquals("Agents updated", RunnerUpdatesModel.title(listOf(row.copy(status = RunnerUpdateStatus.updated))))
    assertEquals("v0.48.1", RunnerUpdatesModel.version("0.48.1"))
    assertEquals("5s so far", RunnerUpdatesModel.elapsed(1_000.0, 6_000))
    assertEquals("1m 5s so far", RunnerUpdatesModel.elapsed(1_000.0, 66_000))
    assertEquals(2f / 3f, RunnerUpdatesModel.progress(row))
    assertEquals("1 running agent keeps v0.46.0 until it restarts.", RunnerUpdatesModel.runningWarning(row))
    assertEquals(emptyList(), RunnerUpdatesModel.updatable(listOf(row)))
  }
}
