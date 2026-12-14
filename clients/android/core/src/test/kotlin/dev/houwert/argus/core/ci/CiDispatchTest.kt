package dev.houwert.argus.core.ci

import dev.houwert.argus.kit.protocol.generated.CiAnnotation
import dev.houwert.argus.kit.protocol.generated.CiAnnotationLevel
import dev.houwert.argus.kit.protocol.generated.CiDispatchForm
import dev.houwert.argus.kit.protocol.generated.CiDispatchInput
import dev.houwert.argus.kit.protocol.generated.CiDispatchInputType
import kotlin.test.Test
import kotlin.test.assertEquals

class CiDispatchTest {
  private fun input(name: String, type: CiDispatchInputType, required: Boolean = false, default: String = "", options: List<String> = emptyList()) =
    CiDispatchInput(name, "", required, default, type, options)

  private val form = CiDispatchForm(
    dispatchable = true,
    inputs = listOf(
      input("tag", CiDispatchInputType.string, required = true),
      input("dry", CiDispatchInputType.boolean),
      input("count", CiDispatchInputType.number, default = "3"),
      input("env", CiDispatchInputType.environment),
      input("level", CiDispatchInputType.choice, options = listOf("patch", "minor")),
    ),
    unreadable = false,
  )

  @Test
  fun prefillsDefaults() {
    val values = CiDispatchValues.of(form)
    assertEquals(mapOf("tag" to "", "dry" to "false", "count" to "3", "env" to "", "level" to "patch"), values.values)
  }

  @Test
  fun flagsMissingRequiredAndBadNumbers() {
    val values = CiDispatchValues.of(form).with("count", "three")
    assertEquals(listOf("tag", "count"), values.problems(form))
    assertEquals(emptyList(), values.with("tag", "v1").with("count", "4").problems(form))
  }

  @Test
  fun sendsOnlyFilledAnswers() {
    val values = CiDispatchValues.of(form).with("tag", " v1 ")
    assertEquals(mapOf("tag" to "v1", "dry" to "false", "count" to "3", "level" to "patch"), values.inputs(form))
  }

  @Test
  fun ordersAnnotationsBySeverity() {
    val list = listOf(
      CiAnnotation(CiAnnotationLevel.notice, message = "n"), CiAnnotation(CiAnnotationLevel.failure, message = "f1"),
      CiAnnotation(CiAnnotationLevel.warning, message = "w"), CiAnnotation(CiAnnotationLevel.failure, message = "f2"),
    )
    assertEquals(listOf("f1", "f2", "w", "n"), list.bySeverity.map { it.message })
  }
}
