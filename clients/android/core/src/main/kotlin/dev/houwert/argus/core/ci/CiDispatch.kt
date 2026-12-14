package dev.houwert.argus.core.ci

import dev.houwert.argus.kit.protocol.generated.CiAnnotation
import dev.houwert.argus.kit.protocol.generated.CiAnnotationLevel
import dev.houwert.argus.kit.protocol.generated.CiDispatchForm
import dev.houwert.argus.kit.protocol.generated.CiDispatchInputType

/** A workflow_dispatch form's answers, as GitHub wants them sent: every value a string. */
data class CiDispatchValues(val values: Map<String, String>) {
  operator fun get(name: String): String = values[name] ?: ""

  fun with(name: String, value: String) = CiDispatchValues(values + (name to value))

  /** Required inputs still empty, or a number field that isn't one. */
  fun problems(form: CiDispatchForm): List<String> = form.inputs.mapNotNull { input ->
    val value = get(input.name).trim()
    when {
      input.required && value.isEmpty() -> input.name
      input.type == CiDispatchInputType.number && value.isNotEmpty() && value.toDoubleOrNull() == null -> input.name
      else -> null
    }
  }

  /** What to send: empty optional answers are left for the workflow's own defaults. */
  fun inputs(form: CiDispatchForm): Map<String, String> =
    form.inputs.mapNotNull { input -> get(input.name).trim().takeIf { it.isNotEmpty() }?.let { input.name to it } }.toMap()

  companion object {
    /** The workflow's defaults; a boolean with none starts off, a choice on its first option. */
    fun of(form: CiDispatchForm) = CiDispatchValues(
      form.inputs.associate { input ->
        val fallback = when (input.type) {
          CiDispatchInputType.boolean -> "false"
          CiDispatchInputType.choice -> input.options.firstOrNull() ?: ""
          else -> ""
        }
        input.name to input.default.ifEmpty { fallback }
      },
    )
  }
}

/** Failures first, then warnings, then notices; GitHub's order within each. */
val List<CiAnnotation>.bySeverity: List<CiAnnotation>
  get() = sortedBy {
    when (it.level) {
      CiAnnotationLevel.failure -> 0
      CiAnnotationLevel.warning -> 1
      else -> 2
    }
  }
