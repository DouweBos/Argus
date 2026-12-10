package dev.houwert.argus.core.routing

import dev.houwert.argus.core.routing.EntityLink.Kind
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class EntityLinkTest {
  @Test
  fun kinds() {
    val cases = mapOf(
      "argus://sessions/s1/agents/a1" to Kind.Agent,
      "argus://sessions/s1/agents" to Kind.Session,
      "argus://sessions/s1/git/history" to Kind.Session,
      "argus://automations/a1" to Kind.Automation,
      "argus://automations/a1/trigger" to Kind.Automation,
      "argus://automations/a1/runs/r1" to Kind.Run,
      "argus://automations/quick/runs/r1" to Kind.Run,
      "argus://teammates/t1" to Kind.Teammate,
      "argus://teammates/t1/memory" to Kind.Teammate,
      "argus://assistant" to Kind.Assistant,
      "argus://pull-requests/acme/web/12" to Kind.PullRequest,
      "argus://issues/ENG-42" to Kind.Issue,
      "argus://inbox/proposals/p1" to Kind.Proposal,
      "argus://inbox" to Kind.Inbox,
      "argus://blueprints/b1" to Kind.Blueprint,
      "argus://devices/ios/ABC" to Kind.Device,
      "argus://usage/cost" to Kind.Usage,
      "argus://settings/keyboard" to Kind.Settings,
      "argus://notifications" to Kind.Screen,
    )
    for ((url, kind) in cases) assertEquals(kind, EntityLink.parse(url)?.kind, url)
  }

  @Test
  fun wireNames() {
    assertEquals("pull_request", Kind.PullRequest.wire)
    assertEquals("run", Kind.Run.wire)
  }

  @Test
  fun keepsThePathAndQuery() {
    assertEquals("/automations/a1/runs/r1?host=mini", EntityLink.parse("argus://automations/a1/runs/r1?host=mini")?.path)
  }

  @Test
  fun ignoresOtherLinks() {
    for (url in listOf("https://argus.houwert.dev/automations", "argus-file:///tmp/a.swift", "argus://nowhere/at/all")) {
      assertNull(EntityLink.parse(url), url)
    }
  }
}
