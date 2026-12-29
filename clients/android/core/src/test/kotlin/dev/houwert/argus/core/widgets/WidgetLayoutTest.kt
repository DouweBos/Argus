package dev.houwert.argus.core.widgets

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.CustomWidget
import dev.houwert.argus.kit.protocol.generated.WidgetNodeType
import dev.houwert.argus.kit.protocol.generated.WidgetRow
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.protocol.generated.WidgetStatus
import dev.houwert.argus.kit.protocol.generated.WidgetView
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.Test

class WidgetLayoutTest {
  private val list = WidgetView(WidgetNodeType.list, rows = (1..10).map { WidgetRow("PR $it") })

  @Test fun aNodeShowsOnlyAtItsSizes() {
    val medium = WidgetView(WidgetNodeType.text, sizes = listOf(WidgetSize.medium, WidgetSize.large))
    assertFalse(WidgetLayout.visible(medium, WidgetSize.small))
    assertTrue(WidgetLayout.visible(medium, WidgetSize.large))
    assertTrue(WidgetLayout.visible(WidgetView(WidgetNodeType.text), WidgetSize.small))
    val stack = WidgetView(WidgetNodeType.stack, children = listOf(medium, list))
    assertEquals(listOf(list), WidgetLayout.children(stack, WidgetSize.small))
  }

  @Test fun rowsAreCutToTheSizeAndTheLimit() {
    assertEquals(2, WidgetLayout.rows(list, WidgetSize.small).size)
    assertEquals(3, WidgetLayout.rows(list, WidgetSize.medium).size)
    assertEquals(8, WidgetLayout.rows(list, WidgetSize.large).size)
    assertEquals(5, WidgetLayout.rows(list.copy(limit = 5.0), WidgetSize.large).size)
    assertEquals(2, WidgetLayout.rows(list.copy(limit = 5.0), WidgetSize.small).size)
  }

  @Test fun aSparklineScalesBetweenItsMinAndMax() {
    assertEquals(listOf(0.0, 0.5, 1.0), WidgetLayout.sparkline(listOf(2.0, 3.0, 4.0)))
    assertEquals(listOf(0.5, 0.5), WidgetLayout.sparkline(listOf(7.0, 7.0)))
    assertEquals(emptyList(), WidgetLayout.sparkline(emptyList()))
  }

  @Test fun aCountdownReadsNowOncePast() {
    val now = 1_797_681_600_000L
    assertEquals("in 3 days", WidgetLayout.countdown(now + 3 * 86_400_000L, now))
    assertEquals("in 5 hours", WidgetLayout.countdown(now + 5 * 3_600_000L, now))
    assertEquals("in 12 min", WidgetLayout.countdown(now + 12 * 60_000L, now))
    assertEquals("Now", WidgetLayout.countdown(now - 1, now))
  }

  @Test fun aWidgetTakesTheNearestSizeItHas() {
    assertEquals(WidgetSize.medium, WidgetLayout.fit(WidgetSize.small, listOf(WidgetSize.medium, WidgetSize.large)))
    assertEquals(WidgetSize.medium, WidgetLayout.fit(WidgetSize.large, listOf(WidgetSize.small, WidgetSize.medium)))
    assertEquals(WidgetSize.large, WidgetLayout.fit(WidgetSize.large, WidgetSize.entries))
  }

  @Test fun theRowCaptionSaysWhenItRefreshedOrWhyNot() {
    val now = 1_797_681_600_000L
    val ok = widget(WidgetStatus.ok, refreshedAt = now - 5 * 60_000)
    assertEquals(WidgetLayout.Caption("Updated 5m ago", warning = false), WidgetLayout.caption(ok, now))
    assertEquals("Refreshing", WidgetLayout.caption(ok.copy(status = WidgetStatus.refreshing), now).text)
    val failed = ok.copy(status = WidgetStatus.failed, refreshedAt = (now - 2 * 3_600_000).toDouble())
    assertEquals(WidgetLayout.Caption("Couldn't refresh · 2h ago", warning = true), WidgetLayout.caption(failed, now))
    assertEquals("Not refreshed yet", WidgetLayout.caption(ok.copy(status = WidgetStatus.never, refreshedAt = null), now).text)
    assertEquals("Waiting for approval in the chat", WidgetLayout.placeholder(WidgetStatus.needsApproval))
  }

  @Test fun staleAfterAnHour() {
    assertFalse(WidgetLayout.isStale(1000, 1000 + WidgetLayout.STALE_AFTER_MILLIS))
    assertTrue(WidgetLayout.isStale(1000, 1001 + WidgetLayout.STALE_AFTER_MILLIS))
    assertFalse(WidgetLayout.isStale(null, 0))
  }

  private fun widget(status: WidgetStatus, refreshedAt: Long?): CustomWidget = ProtocolJson.json.decodeFromString(
    CustomWidget.serializer(),
    """{"id":"w1","title":"PRs to review","accent":"blue","sizes":["small"],"layout":{"type":"text"},"link":null,
      |"source":{"kind":"none","data":null},"refresh_minutes":15,"prompt":null,"template_id":null,"source_label":"GitHub",
      |"status":"${status.rawValue}","error":null,"refreshed_at":$refreshedAt,"view":null,"resolved_link":null,
      |"created_at":0,"updated_at":0}""".trimMargin(),
  )
}
