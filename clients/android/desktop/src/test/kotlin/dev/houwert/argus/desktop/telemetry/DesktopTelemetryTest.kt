package dev.houwert.argus.desktop.telemetry

import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

class DesktopTelemetryTest {
  @AfterTest
  fun reset() {
    DesktopTelemetry.sink = null
  }

  @Test
  fun eventsCarryOnlyTheirEnumsAndBuckets() {
    val seen = mutableListOf<DesktopTelemetryEvent>()
    DesktopTelemetry.sink = { seen += it }
    DesktopTelemetry.capture(DesktopTelemetryEvent.ScreenViewed("/sessions/:sessionId/agents"))
    DesktopTelemetry.capture(DesktopTelemetryEvent.ProjectSettingsSaved(DesktopTelemetryEvent.countBucket(3), personal = true))
    assertEquals(listOf("desktop_screen_viewed", "desktop_project_settings_saved"), seen.map { it.name })
    assertEquals(mapOf("changed" to "2-5", "personal" to true), seen[1].properties)
  }

  @Test
  fun countsAreBucketed() {
    assertEquals(listOf("0", "1", "2-5", "6+"), listOf(0, 1, 5, 40).map(DesktopTelemetryEvent::countBucket))
  }
}
