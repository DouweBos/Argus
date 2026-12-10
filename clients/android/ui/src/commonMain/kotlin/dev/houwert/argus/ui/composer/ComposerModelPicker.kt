package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.agents.ModelName
import dev.houwert.argus.core.automations.isAvailable
import dev.houwert.argus.kit.protocol.generated.RemoteModelInfo
import dev.houwert.argus.kit.protocol.generated.RemoteRunner

// The one picker behind the composer's runner-and-model pill: runner tabs, each runner's models,
// a search across them, and effort.

/** What a null runner means on the host. */
const val DEFAULT_RUNNER_ID = "claude-code"

/** A start's picked runner, else the default; a live agent's own. */
val ComposerModel.effectiveRunnerId: String
  get() = if (starter != null) runner.value?.id ?: DEFAULT_RUNNER_ID else status?.runnerId ?: DEFAULT_RUNNER_ID

val ComposerModel.effectiveRunner: RemoteRunner? get() = host.runners.value.firstOrNull { it.id == effectiveRunnerId }

/** A start picks its runner; a running chat can move to another available one in place. */
val ComposerModel.offersRunnerTabs: Boolean
  get() = if (starter != null) host.runners.value.size > 1 else host.runners.value.count { it.isAvailable } > 1

/** "Opus 5.5": the pill's title beside the runner's mark. */
val ComposerModel.modelPillTitle: String get() = ModelName.short(modelLabel)

/** The models a runner offers: this composer's own for its runner, else declared ones, else what it last reported. */
fun ComposerModel.runnerModels(runnerId: String): List<RemoteModelInfo> {
  if (runnerId == effectiveRunnerId) return models
  val declared = host.runners.value.firstOrNull { it.id == runnerId }?.models.orEmpty()
  if (declared.isNotEmpty()) return declared.map { RemoteModelInfo(it.value, it.displayName, it.description.orEmpty()) }
  return host.lastKnownModels(runnerId)
}

/** The row the effective runner's list highlights; null is its "Default model" row. */
val ComposerModel.currentModelValue: String? get() = ComposerOptions.current(pickedModel, models)?.value

/** The runners searched: every available tab on a start, else the agent's own. */
val ComposerModel.searchableRunners: List<ModelPicker.RunnerRef>
  get() {
    if (!offersRunnerTabs) return listOf(ModelPicker.RunnerRef(effectiveRunnerId, effectiveRunner))
    return host.runners.value.filter { it.isAvailable }.map { ModelPicker.RunnerRef(it.id, it) }
  }

fun ComposerModel.modelSearch(query: String): List<ModelPicker.Group> =
  ModelPicker.search(query, searchableRunners) { runnerModels(it) }

/**
 * Picks [value] (null: the runner's own default) on [runnerId]. Another runner's pick switches the
 * runner first, as model ids don't carry across; the browsed default runner stays unpinned. A
 * running chat moves to it in place.
 */
fun ComposerModel.pickModel(runnerId: String, value: String?, fromSearch: Boolean = false) {
  if (runnerId != effectiveRunnerId) {
    if (starter == null) {
      if (fromSearch) onAffordance?.invoke(ChatInputAffordance.ModelSearch)
      return switchRunner(runnerId, value)
    }
    val target = host.runners.value.firstOrNull { it.id == runnerId } ?: return
    setRunner(target)
    onAffordance?.invoke(ChatInputAffordance.RunnerPicked)
  }
  if (fromSearch) onAffordance?.invoke(ChatInputAffordance.ModelSearch)
  if (value != null) setModel(value)
}

/** Pure, so the rows and the search are testable. */
object ModelPicker {
  /** A runner the picker lists; [runner] is null on an older host that names none. */
  data class RunnerRef(val id: String, val runner: RemoteRunner?) {
    val name: String get() = runner?.displayName ?: if (id == DEFAULT_RUNNER_ID) "Claude Code" else id
  }

  /** One model; a null [value] is a runner with no known models, picked as its own default. */
  data class Row(val value: String?, val title: String, val hint: String? = null)

  data class Group(val runner: RunnerRef, val rows: List<Row>)

  fun rows(models: List<RemoteModelInfo>): List<Row> =
    if (models.isEmpty()) listOf(Row(null, "Default model")) else models.map(::row)

  /** Short names throughout; the CLI's default alias shows the model it runs, marked "Default". */
  fun row(model: RemoteModelInfo): Row =
    Row(model.value, ModelName.short(ModelName.label(model)), if (model.value == "default") "Default" else null)

  /** Runners whose name matches list every model; the rest only their matching ones. */
  fun search(query: String, runners: List<RunnerRef>, modelsOf: (String) -> List<RemoteModelInfo>): List<Group> {
    val needle = query.trim()
    if (needle.isEmpty()) return emptyList()
    return runners.mapNotNull { ref ->
      val models = modelsOf(ref.id)
      if (ref.name.contains(needle, ignoreCase = true)) return@mapNotNull Group(ref, rows(models))
      val matching = models.filter { model ->
        row(model).title.contains(needle, ignoreCase = true) || model.displayName.contains(needle, ignoreCase = true) ||
          model.value.contains(needle, ignoreCase = true)
      }
      if (matching.isEmpty()) null else Group(ref, matching.map(::row))
    }
  }
}
