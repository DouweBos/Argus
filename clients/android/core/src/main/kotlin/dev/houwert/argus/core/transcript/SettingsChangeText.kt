package dev.houwert.argus.core.transcript

import dev.houwert.argus.core.agents.EffortName
import dev.houwert.argus.core.agents.ModelName
import dev.houwert.argus.kit.protocol.generated.RemoteMessageChange
import dev.houwert.argus.kit.protocol.generated.RemoteModelInfo

/** The divider's line where a chat's runner, model or effort changed between turns. */
object SettingsChangeText {
  /** A model as the pickers name it ("Sonnet 5.5"); an unknown id stays raw, null is the default. */
  fun model(id: String?, models: List<RemoteModelInfo> = emptyList()): String =
    if (id == null) "Default model" else ModelName.short(ModelName.label(id, models) ?: id)

  fun text(change: RemoteMessageChange, models: List<RemoteModelInfo> = emptyList()): String? {
    val runner = change.runner
    val model = change.model
    val effort = change.effort
    if (runner != null) {
      val parts = listOfNotNull(runner.to, model?.to?.let { model(it, models) }, effort?.to?.let { "${EffortName.label(it)} effort" })
      return "Switched to ${parts.joinToString(" · ")}"
    }
    return when {
      model != null && effort != null -> "${model(model.to, models)} · ${EffortName.label(effort.to)} effort"
      model != null -> "Model changed to ${model.to?.let { model(it, models) } ?: "Default"}"
      effort != null -> "Effort changed to ${EffortName.label(effort.to)}"
      else -> null
    }
  }
}
