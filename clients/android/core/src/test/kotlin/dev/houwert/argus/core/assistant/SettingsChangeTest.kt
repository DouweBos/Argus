package dev.houwert.argus.core.assistant

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class SettingsChangeTest {
  @Test fun readsAnUpdateSettingsResult() {
    val change = SettingsChange.parse(
      """{"change_id":"c1","scope":"app","deltas":[{"key":"theme","before":"dark","after":"light"},{"key":"notify_finished","after":false}]}""",
    )!!
    assertEquals("c1", change.id)
    assertEquals("Settings", change.scopeTitle)
    assertEquals(
      listOf(
        SettingsChange.Row("theme", "Theme", "Dark", "Light"),
        SettingsChange.Row("notify_finished", "Notify finished", "Default", "Off"),
      ),
      change.rows,
    )
  }

  @Test fun showsValuesAsWords() {
    assertEquals("14", SettingsChange.value(JsonPrimitive(14)))
    assertEquals("14", SettingsChange.value(JsonPrimitive(14.0)))
    assertEquals("1.5", SettingsChange.value(JsonPrimitive(1.5)))
    assertEquals("On", SettingsChange.value(JsonPrimitive(true)))
    assertEquals("Default", SettingsChange.value(JsonNull))
    assertEquals("Empty", SettingsChange.value(JsonPrimitive("")))
    assertEquals("dbos/", SettingsChange.value(JsonPrimitive("dbos/")))
    assertEquals("Default app", SettingsChange.value(JsonPrimitive("default_app")))
    assertEquals("2 items", SettingsChange.value(JsonArray(listOf(JsonPrimitive("a"), JsonPrimitive("b")))))
    assertEquals("Custom", SettingsChange.value(JsonObject(emptyMap())))
    assertEquals("Display size", SettingsChange.label("ui_scale"))
  }

  @Test fun ignoresAnythingElse() {
    assertNull(SettingsChange.parse("Unknown app setting: nope."))
  }
}
