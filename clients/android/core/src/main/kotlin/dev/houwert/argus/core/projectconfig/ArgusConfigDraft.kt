package dev.houwert.argus.core.projectconfig

import java.util.UUID
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull

/**
 * A project's config as Project Settings edits it, ArgusCore's `ArgusConfigDraft` ported: every field
 * in the shapes a form binds to (numbers stay text until saved). Read from the raw file and
 * written back over it, so keys this app doesn't know survive.
 */
data class ArgusConfigDraft(
  val copy: List<Item> = emptyList(),
  val symlink: List<Item> = emptyList(),
  val commands: List<Item> = emptyList(),
  /** `{ path, exclude }` entries: the form edits the path, the excludes ride along. */
  internal val copyExcludes: Map<String, JsonElement> = emptyMap(),
  internal val symlinkExcludes: Map<String, JsonElement> = emptyMap(),
  val teardownCommands: List<Item> = emptyList(),
  val worktreePoolEnabled: Boolean = true,
  val worktreePoolKeep: List<Item> = emptyList(),
  val disposable: List<DisposableRule> = emptyList(),
  val workspaceEnv: List<EnvVar> = emptyList(),
  val run: List<RunCommand> = emptyList(),
  val singleRuntime: Boolean = false,
  val terminals: List<Terminal> = emptyList(),
  val browserUrl: String = "",
  /** The project's icon, repo-relative; empty lets Argus find one. */
  val icon: String = "",
  val browserPresets: List<BrowserPreset> = emptyList(),
  val deeplinks: List<Deeplink> = emptyList(),
  val protectedBranches: List<Item> = emptyList(),
  val protectDefaultBranch: Boolean = false,
  val oneSessionPerStack: Boolean = true,
  val defaultBaseBranch: String = "",
  val autoFetchMinutes: Int = 0,
  val releaseNotes: List<ReleasePattern> = emptyList(),
  /** `current` or `worktree`; empty follows the app setting. */
  val newAgentWorkspace: String = "",
  val autoContinueOnLimit: Boolean = false,
  val autoSwitchAccountOnLimit: Boolean = false,
  /** The Claude account new sessions run as when they pin none; empty follows the active account. */
  val claudeAccountId: String = "",
  val llmRunner: String = "",
  val llmModel: String = "",
  val relatedProjects: List<RelatedProject> = emptyList(),
  val disabledTools: List<String> = emptyList(),
  val autonomyCeiling: String? = null,
  val automationPathDenylist: String = "",
  val disabledAutomations: String = "",
) {
  /** One row of a list; the id keeps a row's field focused while its neighbours change. */
  data class Item(val value: String = "", val id: String = newId())
  data class Terminal(val name: String = "", val dir: String = "", val id: String = newId())
  data class RunCommand(
    val title: String = "",
    val command: String = "",
    val cwd: String = "",
    val restartOnRerun: Boolean = false,
    val requires: List<String> = emptyList(),
    val id: String = newId(),
  )
  data class EnvVar(val name: String = "", val baseValue: String = "", val range: String = "", val strategy: String = "hash", val id: String = newId())
  data class BrowserPreset(
    val key: String = "",
    val label: String = "",
    val width: String = "",
    val height: String = "",
    val userAgent: String = "",
    val id: String = newId(),
  )
  /** A leaf link, or a folder when [children] is set. */
  data class Deeplink(val label: String = "", val url: String = "", val children: List<Deeplink>? = null, val id: String = newId()) {
    val isFolder: Boolean get() = children != null
  }
  data class DisposableRule(val glob: String = "", val olderThanDays: String = "", val id: String = newId())
  data class RelatedProject(val path: String = "", val description: String = "", val id: String = newId())
  data class ReleasePattern(val glob: String = "", val format: String = "changesets", val labels: List<Label> = emptyList(), val id: String = newId()) {
    data class Label(val name: String = "", val selector: String = "", val tone: String = "", val id: String = newId())
  }

  /** Equal in what it would save: row ids don't count. */
  fun sameAs(other: ArgusConfigDraft, raw: Map<String, JsonElement>): Boolean = applied(raw) == other.applied(raw)

  /** The file to write: [raw] with every owned key replaced by the draft's value, or removed when empty. */
  fun applied(raw: Map<String, JsonElement>): Map<String, JsonElement> {
    val out = LinkedHashMap(raw.filterKeys { it !in OWNED_KEYS && it !in RETIRED_KEYS })
    fun set(key: String, value: JsonElement?) {
      if (value == null) out.remove(key) else out[key] = value
    }
    // Always written, even empty, as the Mac does.
    val setup = LinkedHashMap(raw.obj("setup"))
    setup.put("copy", setupValue(copy, copyExcludes))
    setup.put("symlink", setupValue(symlink, symlinkExcludes))
    setup.put("commands", nonEmpty(commands.map { it.value }.filter { it.isNotEmpty() }.map(::JsonPrimitive)))
    out["setup"] = JsonObject(setup.filterValues { it != null }.mapValues { it.value!! })

    set("teardown", merged(raw.obj("teardown"), "commands" to nonEmpty(values(teardownCommands))))
    set("worktree_pool", merged(raw.obj("worktree_pool"), "enabled" to if (worktreePoolEnabled) null else JsonPrimitive(false), "keep" to nonEmpty(values(worktreePoolKeep))))
    set("disk_cleanup", merged(raw.obj("disk_cleanup"), "disposable" to nonEmpty(disposable.mapNotNull(::disposableValue))))
    set(
      "terminals",
      nonEmpty(terminals.filter { it.name.isNotEmpty() || it.dir.isNotEmpty() }.map { JsonObject(mapOf("name" to JsonPrimitive(it.name), "dir" to JsonPrimitive(it.dir))) }),
    )
    set("run", nonEmpty(run.mapNotNull(::runValue)))
    set("workspace_env", nonEmpty(workspaceEnv.mapNotNull(::envValue)))
    set(
      "related_projects",
      nonEmpty(
        relatedProjects.mapNotNull { project ->
          val path = project.path.trim().takeIf { it.isNotEmpty() } ?: return@mapNotNull null
          JsonObject(mapOf("path" to JsonPrimitive(path), "description" to JsonPrimitive(project.description.trim())))
        },
      ),
    )
    set("browser_url", trimmed(browserUrl))
    set("icon", trimmed(icon))
    set("browser_presets", nonEmpty(browserPresets.mapNotNull(::presetValue)))
    set("simulator_deeplinks", nonEmpty(deeplinkValues(deeplinks)))
    set("new_agent_workspace", newAgentWorkspace.takeIf { it.isNotEmpty() }?.let(::JsonPrimitive))
    set("auto_continue_on_limit", if (autoContinueOnLimit) JsonPrimitive(true) else null)
    set("auto_switch_account_on_limit", if (autoSwitchAccountOnLimit) JsonPrimitive(true) else null)
    set("claude_account_id", trimmed(claudeAccountId))
    set("protected_branches", nonEmpty(protectedBranches.map { it.value }.filter { it.isNotEmpty() }.map(::JsonPrimitive)))
    set("protect_default_branch", if (protectDefaultBranch) JsonPrimitive(true) else null)
    set("one_session_per_stack", if (oneSessionPerStack) null else JsonPrimitive(false))
    set("default_base_branch", trimmed(defaultBaseBranch))
    set("single_runtime", if (singleRuntime) JsonPrimitive(true) else null)
    set("auto_fetch_minutes", if (autoFetchMinutes > 0) JsonPrimitive(autoFetchMinutes) else null)
    set("release_note_patterns", nonEmpty(releaseNotes.mapNotNull(::patternValue)))
    set("llm", merged(raw.obj("llm"), "runner" to trimmed(llmRunner), "model" to trimmed(llmModel)))
    set("tools", merged(raw.obj("tools"), "disabled" to nonEmpty(disabledTools.map(::JsonPrimitive))))
    set(
      "automations",
      merged(
        raw.obj("automations"),
        "autonomy_ceiling" to autonomyCeiling?.let(::JsonPrimitive),
        "path_denylist" to nonEmpty(commaList(automationPathDenylist).map(::JsonPrimitive)),
        "disabled" to nonEmpty(commaList(disabledAutomations).map(::JsonPrimitive)),
      ),
    )
    return out
  }

  /** Top-level keys this draft saves differently from [initial], so a round trip's normalisation isn't an edit. */
  fun editedKeys(initial: ArgusConfigDraft, raw: Map<String, JsonElement>): List<String> {
    val before = initial.applied(raw)
    val after = applied(raw)
    return (before.keys + after.keys).filter { before[it] != after[it] }.sorted()
  }

  /** Other run commands [command] may depend on, by title. */
  fun requirableTitles(command: RunCommand): List<String> =
    run.filter { it.id != command.id }.map { it.title.trim() }.filter { it.isNotEmpty() }

  companion object {
    val AUTONOMY_LEVELS = listOf("propose", "draft", "pr", "auto_merge")
    /** The Git settings' choices; any other saved value is kept as is. */
    val AUTO_FETCH_OPTIONS = listOf(0, 5, 15, 60)
    val RELEASE_FORMATS = listOf("changesets", "regex", "json", "yaml", "xml")

    /** The tools a project can mask off; macOS apps is the Mac's alone. */
    val TOOLS = listOf(
      Triple("device-recording", "Device recording", "Stream Android emulator screens into the runtime panel."),
      Triple("device-inspector", "Device UI inspector", "Inspect view hierarchy, accessibility, and layout on a connected device."),
      Triple("device-control", "Device control (conductor)", "Drive devices with the conductor CLI: deep links, taps, keyboard, navigation."),
      Triple("device-debug", "Device debug streams", "Tail device logs, memory, and other conductor probes from the Debug panel."),
    )

    internal val OWNED_KEYS = setOf(
      "setup", "teardown", "terminals", "run", "workspace_env", "related_projects", "browser_url", "browser_presets", "icon",
      "simulator_deeplinks", "auto_continue_on_limit", "auto_switch_account_on_limit", "claude_account_id", "protected_branches",
      "protect_default_branch", "default_base_branch", "single_runtime", "auto_fetch_minutes", "release_note_patterns",
      "llm", "tools", "automations", "worktree_pool", "disk_cleanup", "new_agent_workspace",
      "one_session_per_stack",
    )

    /** Settings Argus no longer reads; saving drops them. */
    internal val RETIRED_KEYS = setOf(
      "platforms", "agent_prompt", "mcp_servers", "pull_request_template", "min_argus_version", "save_chat_history", "verify",
    )

    fun newId(): String = UUID.randomUUID().toString()

    fun from(raw: Map<String, JsonElement>): ArgusConfigDraft {
      val setup = raw.obj("setup")
      val (copy, copyExcludes) = setupEntries(setup["copy"])
      val (symlink, symlinkExcludes) = setupEntries(setup["symlink"])
      val pool = raw.obj("worktree_pool")
      val llm = raw.obj("llm")
      val automations = raw.obj("automations")
      return ArgusConfigDraft(
        copy = copy, symlink = symlink, copyExcludes = copyExcludes, symlinkExcludes = symlinkExcludes,
        commands = strings(setup["commands"]).map { Item(it) },
        teardownCommands = strings(raw.obj("teardown")["commands"]).map { Item(it) },
        worktreePoolEnabled = pool["enabled"].bool ?: true,
        worktreePoolKeep = strings(pool["keep"]).map { Item(it) },
        disposable = objects(raw.obj("disk_cleanup")["disposable"]).map { DisposableRule(it["glob"].str.orEmpty(), text(it["older_than_days"])) },
        workspaceEnv = objects(raw["workspace_env"]).map {
          EnvVar(it["name"].str.orEmpty(), text(it["base_value"]), text(it["range"]), it["strategy"].str?.takeIf { s -> s == "sequential" } ?: "hash")
        },
        run = objects(raw["run"]).map {
          RunCommand(it["title"].str.orEmpty(), it["command"].str.orEmpty(), it["cwd"].str.orEmpty(), it["restartOnRerun"].bool ?: false, strings(it["requires"]))
        },
        singleRuntime = raw["single_runtime"].bool ?: false,
        terminals = objects(raw["terminals"]).map { Terminal(it["name"].str.orEmpty(), it["dir"].str.orEmpty()) },
        browserUrl = raw["browser_url"].str.orEmpty(),
        icon = raw["icon"].str.orEmpty(),
        browserPresets = objects(raw["browser_presets"]).map {
          BrowserPreset(it["id"].str.orEmpty(), it["label"].str.orEmpty(), text(it["width"]), text(it["height"]), it["user_agent"].str.orEmpty())
        },
        deeplinks = deeplinks(raw["simulator_deeplinks"]),
        protectedBranches = strings(raw["protected_branches"]).map { Item(it) },
        protectDefaultBranch = raw["protect_default_branch"].bool ?: false,
        oneSessionPerStack = raw["one_session_per_stack"].bool ?: true,
        defaultBaseBranch = raw["default_base_branch"].str.orEmpty(),
        autoFetchMinutes = ((raw["auto_fetch_minutes"] as? JsonPrimitive)?.let { it.intOrNull ?: it.doubleOrNull?.toInt() } ?: 0).coerceAtLeast(0),
        releaseNotes = ((raw["release_note_patterns"] as? JsonArray) ?: JsonArray(emptyList())).mapNotNull(::releasePattern),
        newAgentWorkspace = raw["new_agent_workspace"].str.orEmpty(),
        autoContinueOnLimit = raw["auto_continue_on_limit"].bool ?: false,
        autoSwitchAccountOnLimit = raw["auto_switch_account_on_limit"].bool ?: false,
        claudeAccountId = raw["claude_account_id"].str.orEmpty(),
        llmRunner = llm["runner"].str.orEmpty(),
        llmModel = llm["model"].str.orEmpty(),
        relatedProjects = objects(raw["related_projects"]).map { RelatedProject(it["path"].str.orEmpty(), it["description"].str.orEmpty()) },
        disabledTools = strings(raw.obj("tools")["disabled"]),
        autonomyCeiling = automations["autonomy_ceiling"].str?.takeIf { it in AUTONOMY_LEVELS },
        automationPathDenylist = strings(automations["path_denylist"]).joinToString(", "),
        disabledAutomations = strings(automations["disabled"]).joinToString(", "),
      )
    }

    // Reading

    private val JsonElement?.str: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
    private val JsonElement?.bool: Boolean? get() = (this as? JsonPrimitive)?.booleanOrNull

    private fun Map<String, JsonElement>.obj(key: String): Map<String, JsonElement> = (this[key] as? JsonObject) ?: emptyMap()

    private fun strings(value: JsonElement?): List<String> = (value as? JsonArray)?.mapNotNull { it.str }.orEmpty()

    private fun objects(value: JsonElement?): List<JsonObject> = (value as? JsonArray)?.filterIsInstance<JsonObject>().orEmpty()

    /** A number or numeric string as the text a field shows. */
    private fun text(value: JsonElement?): String {
      val primitive = value as? JsonPrimitive ?: return ""
      if (primitive.isString) return primitive.content
      val number = primitive.doubleOrNull ?: return ""
      return if (number == Math.rint(number) && kotlin.math.abs(number) < 1e15) number.toLong().toString() else number.toString()
    }

    private fun setupEntries(value: JsonElement?): Pair<List<Item>, Map<String, JsonElement>> {
      val items = mutableListOf<Item>()
      val excludes = mutableMapOf<String, JsonElement>()
      for (entry in (value as? JsonArray).orEmpty()) {
        val path = entry.str ?: (entry as? JsonObject)?.get("path").str ?: continue
        items += Item(path)
        val exclude = (entry as? JsonObject)?.get("exclude")
        if (exclude is JsonArray && exclude.isNotEmpty()) excludes[path] = exclude
      }
      return items to excludes
    }

    private fun deeplinks(value: JsonElement?): List<Deeplink> = objects(value).map { entry ->
      val children = entry["children"]
      if (children is JsonArray) Deeplink(entry["label"].str.orEmpty(), children = deeplinks(children))
      else Deeplink(entry["label"].str.orEmpty(), entry["url"].str.orEmpty())
    }

    /** A bare glob is a changesets pattern, as the host reads it. */
    private fun releasePattern(value: JsonElement): ReleasePattern? {
      value.str?.let { return ReleasePattern(it) }
      val obj = value as? JsonObject ?: return null
      val format = obj["format"].str ?: "changesets"
      return ReleasePattern(
        obj["glob"].str.orEmpty(),
        if (format in RELEASE_FORMATS) format else "changesets",
        objects(obj["labels"]).map { ReleasePattern.Label(it["name"].str.orEmpty(), it["selector"].str.orEmpty(), it["tone"].str.orEmpty()) },
      )
    }

    // Writing

    private fun nonEmpty(values: List<JsonElement>): JsonElement? = if (values.isEmpty()) null else JsonArray(values)

    private fun trimmed(text: String): JsonElement? = text.trim().takeIf { it.isNotEmpty() }?.let(::JsonPrimitive)

    private fun values(items: List<Item>): List<JsonElement> = items.map { it.value.trim() }.filter { it.isNotEmpty() }.map(::JsonPrimitive)

    private fun commaList(text: String): List<String> = text.split(',').map { it.trim() }.filter { it.isNotEmpty() }

    /** [base] with [fields] laid over it (null removes one); null when nothing is left. */
    private fun merged(base: Map<String, JsonElement>, vararg fields: Pair<String, JsonElement?>): JsonElement? {
      val out = LinkedHashMap(base)
      for ((key, value) in fields) if (value == null) out.remove(key) else out[key] = value
      return if (out.isEmpty()) null else JsonObject(out)
    }

    private fun setupValue(items: List<Item>, excludes: Map<String, JsonElement>): JsonElement? =
      nonEmpty(
        items.map { it.value }.filter { it.isNotEmpty() }.map { path ->
          excludes[path]?.let { JsonObject(mapOf("path" to JsonPrimitive(path), "exclude" to it)) } ?: JsonPrimitive(path)
        },
      )

    private fun runValue(command: RunCommand): JsonElement? {
      val title = command.title.trim()
      val line = command.command.trim()
      if (title.isEmpty() || line.isEmpty()) return null
      val out = linkedMapOf<String, JsonElement>("title" to JsonPrimitive(title), "command" to JsonPrimitive(line), "restartOnRerun" to JsonPrimitive(command.restartOnRerun))
      trimmed(command.cwd)?.let { out["cwd"] = it }
      nonEmpty(command.requires.map { it.trim() }.filter { it.isNotEmpty() }.map(::JsonPrimitive))?.let { out["requires"] = it }
      return JsonObject(out)
    }

    private fun disposableValue(rule: DisposableRule): JsonElement? {
      val glob = rule.glob.trim().takeIf { it.isNotEmpty() } ?: return null
      val out = linkedMapOf<String, JsonElement>("glob" to JsonPrimitive(glob))
      rule.olderThanDays.trim().toIntOrNull()?.takeIf { it > 0 }?.let { out["older_than_days"] = JsonPrimitive(it) }
      return JsonObject(out)
    }

    private fun envValue(env: EnvVar): JsonElement? {
      val name = env.name.trim().takeIf { it.isNotEmpty() } ?: return null
      val out = linkedMapOf<String, JsonElement>("name" to JsonPrimitive(name))
      out["base_value"] = JsonPrimitive(env.baseValue.trim().toIntOrNull()?.takeIf { it >= 0 } ?: 8081)
      env.range.trim().toIntOrNull()?.takeIf { it > 0 }?.let { out["range"] = JsonPrimitive(it) }
      if (env.strategy != "hash") out["strategy"] = JsonPrimitive(env.strategy)
      return JsonObject(out)
    }

    private fun presetValue(preset: BrowserPreset): JsonElement? {
      val key = preset.key.trim().takeIf { it.isNotEmpty() } ?: return null
      fun size(text: String, fallback: Int) = JsonPrimitive(text.trim().toIntOrNull()?.takeIf { it > 0 } ?: fallback)
      val out = linkedMapOf<String, JsonElement>("id" to JsonPrimitive(key), "width" to size(preset.width, 375), "height" to size(preset.height, 667))
      trimmed(preset.label)?.let { out["label"] = it }
      trimmed(preset.userAgent)?.let { out["user_agent"] = it }
      return JsonObject(out)
    }

    /** Unlabelled entries, links without a URL and empty folders are dropped. */
    private fun deeplinkValues(entries: List<Deeplink>): List<JsonElement> = entries.mapNotNull { entry ->
      val label = entry.label.trim().takeIf { it.isNotEmpty() } ?: return@mapNotNull null
      val children = entry.children
      if (children != null) {
        val kids = deeplinkValues(children)
        if (kids.isEmpty()) null else JsonObject(mapOf("label" to JsonPrimitive(label), "children" to JsonArray(kids)))
      } else {
        val url = entry.url.trim().takeIf { it.isNotEmpty() } ?: return@mapNotNull null
        JsonObject(mapOf("label" to JsonPrimitive(label), "url" to JsonPrimitive(url)))
      }
    }

    private fun patternValue(pattern: ReleasePattern): JsonElement? {
      val glob = pattern.glob.trim().takeIf { it.isNotEmpty() } ?: return null
      val labels = pattern.labels.mapNotNull { label ->
        val name = label.name.trim()
        val selector = label.selector.trim()
        if (name.isEmpty() || selector.isEmpty()) return@mapNotNull null
        val out = linkedMapOf<String, JsonElement>("name" to JsonPrimitive(name), "selector" to JsonPrimitive(selector))
        if (label.tone.isNotEmpty()) out["tone"] = JsonPrimitive(label.tone)
        JsonObject(out)
      }
      return JsonObject(mapOf("glob" to JsonPrimitive(glob), "format" to JsonPrimitive(pattern.format), "labels" to JsonArray(labels)))
    }
  }
}
