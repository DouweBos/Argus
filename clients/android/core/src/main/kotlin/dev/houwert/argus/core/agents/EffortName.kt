package dev.houwert.argus.core.agents

/** How an effort level reads in the picker and the transcript; null is the CLI default. */
object EffortName {
  const val ULTRACODE = "ultracode"

  fun label(level: String?): String = when (level) {
    null -> "Default"
    "low" -> "Low"
    "medium" -> "Medium"
    "high" -> "High"
    "xhigh" -> "Extra high"
    "max" -> "Max"
    ULTRACODE -> "Ultracode"
    else -> level
  }
}
