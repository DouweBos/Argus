package dev.houwert.argus.core.ci

import dev.houwert.argus.kit.protocol.generated.CiRun
import dev.houwert.argus.kit.protocol.generated.CiStatus
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CiTest {
  private fun run(id: Int, created: String, status: CiStatus = CiStatus.success) = CiRun(
    id = id.toDouble(), number = id.toDouble(), attempt = 1.0, title = "t$id", workflowId = 1.0, workflowName = "CI",
    workflowPath = ".github/workflows/ci.yml", event = "push", branch = "main", headSha = "abc", status = status,
    actor = "me", createdAt = created, updatedAt = created, url = "https://github.com/o/r/actions/runs/$id",
  )

  @Test
  fun stripsTimestampsAndReadsMarkers() {
    val text = "﻿2024-05-01T10:00:00.1234567Z ##[group]Run actions/checkout@v4\n" +
      "2024-05-01T10:00:01.0000000Z with: x\n" +
      "2024-05-01T10:00:02.0000000Z ##[endgroup]\n" +
      "2024-05-01T10:00:03.0000000Z [command]/usr/bin/git version\n" +
      "2024-05-01T10:00:04.0000000Z ##[error]Process completed with exit code 1.\n"
    val lines = CiLog.lines(text)
    assertEquals(
      listOf(
        CiLogLine("Run actions/checkout@v4", CiLogLine.Kind.Group),
        CiLogLine("with: x", CiLogLine.Kind.Plain),
        CiLogLine("/usr/bin/git version", CiLogLine.Kind.Command),
        CiLogLine("Process completed with exit code 1.", CiLogLine.Kind.Error),
      ),
      lines,
    )
  }

  @Test
  fun leavesLinesWithoutATimestampAlone() {
    assertEquals(listOf(CiLogLine("plain 2024 text", CiLogLine.Kind.Plain)), CiLog.lines("plain 2024 text"))
  }

  @Test
  fun firstPageKeepsOlderPagesBelowIt() {
    val existing = (1..4).map { run(10 - it, "2024-05-0${9 - it}T00:00:00Z") } // 9..6, created 08..05
    val page = listOf(run(11, "2024-05-10T00:00:00Z"), run(9, "2024-05-08T00:00:00Z", CiStatus.failure))
    val merged = Ci.mergeFirstPage(page, existing, pageSize = 2)
    assertEquals(listOf(11, 9, 8, 7, 6), merged.map { it.id.toInt() })
    assertEquals(CiStatus.failure, merged[1].status)
  }

  @Test
  fun aShortFirstPageIsTheWholeList() {
    val existing = listOf(run(2, "2024-05-02T00:00:00Z"), run(1, "2024-05-01T00:00:00Z"))
    assertEquals(listOf(3), Ci.mergeFirstPage(listOf(run(3, "2024-05-03T00:00:00Z")), existing, pageSize = 2).map { it.id.toInt() })
  }

  @Test
  fun formatsDurations() {
    val now = Instant.parse("2024-05-01T11:00:00Z")
    assertEquals("38s", Ci.duration("2024-05-01T10:00:00Z", "2024-05-01T10:00:38Z"))
    assertEquals("4m 12s", Ci.duration("2024-05-01T10:00:00Z", "2024-05-01T10:04:12Z"))
    assertEquals("1h 0m", Ci.duration("2024-05-01T10:00:00Z", null, now))
    assertEquals(null, Ci.duration(null, null))
  }

  @Test
  fun activeIsQueuedOrRunning() {
    assertTrue(CiStatus.queued.isActive && CiStatus.inProgress.isActive)
    assertTrue(CiStatus.entries.filterNot { it.isActive }.size == 5)
  }
}
