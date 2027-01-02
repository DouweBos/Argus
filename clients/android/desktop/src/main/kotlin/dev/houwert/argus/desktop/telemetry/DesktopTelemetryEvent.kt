package dev.houwert.argus.desktop.telemetry

/**
 * Every event Argus for Windows and Linux sends, each subclass carrying its own props, so wrong
 * props don't compile. Only what the host can't see: the app around it, its windows, navigation,
 * the tray and updates. Sessions, agents and merges are the host's to count.
 *
 * Every event and prop is documented in `docs/telemetry-events.md`; `telemetryDocs.test.ts` fails otherwise.
 * Never ids, names, paths or anything typed: enums, booleans and buckets only.
 */
sealed interface DesktopTelemetryEvent {
  val name: String
  val properties: Map<String, Any> get() = emptyMap()

  // Lifecycle

  /** The window is up; [install] is how this copy was installed (`msi`, `deb`, `appimage`, `dev`). */
  data class Launched(val os: String, val install: String) : DesktopTelemetryEvent {
    override val name = "desktop_launched"
    override val properties get() = mapOf("os" to os, "install" to install)
  }

  /** [via] is `menu`, `tray`, `window` or `update` (quitting to install one). */
  data class Quit(val via: String) : DesktopTelemetryEvent {
    override val name = "desktop_quit"
    override val properties get() = mapOf("via" to via)
  }

  /** The supervised host: [event] is `started`, `crashed`, `gave_up`, `lock_conflict`, `attached` or `holder_exited`. */
  data class HostEvent(val event: String, val restarts: Int) : DesktopTelemetryEvent {
    override val name = "desktop_host_event"
    override val properties get() = mapOf("event" to event, "restarts" to restarts)
  }

  /** The image editor closed: [done] or cancelled, and what the kept edits hold. */
  data class ImageEdited(
    val done: Boolean,
    val marksBucket: String,
    val cropped: Boolean,
    val rotated: Boolean,
    val redacted: Boolean,
    val drew: Boolean,
  ) : DesktopTelemetryEvent {
    override val name = "desktop_image_edited"
    override val properties get() = mapOf(
      "action" to if (done) "done" else "cancel", "marks" to marksBucket, "cropped" to cropped, "rotated" to rotated,
      "redacted" to redacted, "drew" to drew,
    )
  }

  /** A chat image couldn't be fetched for a reason the host can't see: [reason] is `timeout`, `connection` or `decode`; [source] is `chat` or `agent_message` (a file an agent showed by path). */
  data class ImageFetchFailed(val reason: String, val retry: Boolean, val sizeBucket: String, val source: String) : DesktopTelemetryEvent {
    override val name = "desktop_image_fetch_failed"
    override val properties get() = mapOf("reason" to reason, "retry" to retry, "size_bucket" to sizeBucket, "source" to source)
  }

  // Navigation

  /** A screen came up; [screen] is its route pattern, never its ids. */
  data class ScreenViewed(val screen: String) : DesktopTelemetryEvent {
    override val name = "desktop_screen_viewed"
    override val properties get() = mapOf("screen" to screen)
  }

  /** Back or forward through the window's history; [direction] is `back` or `forward`. */
  data class HistoryMoved(val direction: String) : DesktopTelemetryEvent {
    override val name = "desktop_history_moved"
    override val properties get() = mapOf("direction" to direction)
  }

  /** The runtime panel opened or closed; [onSession] when it is a session's. */
  data class PanelToggled(val open: Boolean, val onSession: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_panel_toggled"
    override val properties get() = mapOf("open" to open, "on_session" to onSession)
  }

  /** A teammate's thread opened from its anchor in the timeline; [surface] is `slack`, `linear`, `handoff` or `direct`. */
  data class TeammateThreadOpened(val surface: String) : DesktopTelemetryEvent {
    override val name = "desktop_teammate_thread_opened"
    override val properties get() = mapOf("surface" to surface)
  }

  /** A part of the teammates list's Now strip opened what it counts; [part] is `working`, `reports` or `upcoming`. */
  data class TeammatesNowOpened(val part: String) : DesktopTelemetryEvent {
    override val name = "desktop_teammates_now_opened"
    override val properties get() = mapOf("part" to part)
  }

  /** An `argus://` pill in a chat message opened its screen; [kind] is what it points at (`agent`, `run`, `settings`…). */
  data class EntityLinkOpened(val kind: String) : DesktopTelemetryEvent {
    override val name = "desktop_entity_link_opened"
    override val properties get() = mapOf("kind" to kind)
  }

  /** A reference card under a chat message opened its screen; [kind] is `agent`, `session`, `proposal`, `pull_request`, `issue` or `run`. */
  data class ReferenceCardOpened(val kind: String) : DesktopTelemetryEvent {
    override val name = "desktop_reference_card_opened"
    override val properties get() = mapOf("kind" to kind)
  }

  /** A runtime tab opened; [tab] is its kind (`terminal`, `browser`, `device`, `diff`, `files`, `pull_request`). */
  data class RuntimeTabOpened(val tab: String) : DesktopTelemetryEvent {
    override val name = "desktop_runtime_tab_opened"
    override val properties get() = mapOf("tab" to tab)
  }

  /** One of the session's Artifacts opened from the runtime panel; [via] is `menu` (the + menu) or `empty_state`. */
  data class ArtifactOpened(val via: String) : DesktopTelemetryEvent {
    override val name = "desktop_artifact_opened"
    override val properties get() = mapOf("via" to via)
  }

  /** The palette ran something; [kind] is `command`, `screen`, `project` or `session`. */
  data class PaletteUsed(val kind: String, val searched: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_palette_used"
    override val properties get() = mapOf("kind" to kind, "searched" to searched)
  }

  /** A sidebar right-click action; [action] is `rename`, `merge`, `delete`, `new_session`, `project_settings`, `reveal` or `remove_project`. */
  data class SidebarAction(val action: String) : DesktopTelemetryEvent {
    override val name = "desktop_sidebar_action"
    override val properties get() = mapOf("action" to action)
  }

  /** The session limits pinned above the sidebar's foot: [action] is `pin`, `unpin` or `open` (clicked to open Usage). */
  data class SidebarUsageUsed(val action: String) : DesktopTelemetryEvent {
    override val name = "desktop_sidebar_usage_used"
    override val properties get() = mapOf("action" to action)
  }

  /** A sidebar project folder was collapsed or expanded; the host counts the folder edits themselves. */
  data class SidebarFolderToggled(val collapsed: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_sidebar_folder_toggled"
    override val properties get() = mapOf("collapsed" to collapsed)
  }

  /** A sidebar project's root checkout, behind its upstream, was pulled from its right-click menu. */
  data class SidebarProjectPulled(val success: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_sidebar_project_pulled"
    override val properties get() = mapOf("success" to success)
  }

  // Settings and setup

  /** A Settings page came up; [page] is its id. */
  data class SettingsOpened(val page: String) : DesktopTelemetryEvent {
    override val name = "desktop_settings_opened"
    override val properties get() = mapOf("page" to page)
  }

  /** Project Settings saved; [changed] is a bucket of the top-level keys edited. */
  data class ProjectSettingsSaved(val changed: String, val personal: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_project_settings_saved"
    override val properties get() = mapOf("changed" to changed, "personal" to personal)
  }

  /** A project added from a folder; [success] false when the host refused it. */
  data class ProjectAdded(val success: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_project_added"
    override val properties get() = mapOf("success" to success)
  }

  /** A prerequisite's one-click fix ran; [prereq] is its check id. */
  data class PrereqFixed(val prereq: String, val success: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_prereq_fixed"
    override val properties get() = mapOf("prereq" to prereq, "success" to success)
  }

  /** A huddle action from the session toolbar; [action] is `start`, `stop`, `approve`, `deny`, `remove` or `say`. */
  /** A pull request's checks unfolded or folded, or a check opened its run or its details page; [action] and [surface] are wire values. */
  data class PullRequestChecksUsed(val action: String, val surface: String) : DesktopTelemetryEvent {
    override val name = "desktop_pull_request_checks_used"
    override val properties get() = mapOf("action" to action, "surface" to surface)
  }

  data class HuddleUsed(val action: String) : DesktopTelemetryEvent {
    override val name = "desktop_huddle_used"
    override val properties get() = mapOf("action" to action)
  }

  /**
   * Something on an automation's Overview was used: [action] is `sentence_link`, `strip_run`, `status_action`,
   * `first_run` or `show_all`; [page] only for a sentence link, the settings page it opened.
   */
  data class AutomationOverviewUsed(val action: String, val page: String? = null) : DesktopTelemetryEvent {
    override val name = "desktop_automation_overview_used"
    override val properties get() = listOfNotNull("action" to action, page?.let { "page" to it }).toMap()
  }

  // Git and code

  /** Staged, unstaged or discarded part of a file; [scope] is `hunk` or `lines`, the host only sees a patch. */
  data class GitPatchApplied(val action: String, val scope: String) : DesktopTelemetryEvent {
    override val name = "desktop_git_patch_applied"
    override val properties get() = mapOf("action" to action, "scope" to scope)
  }

  /** The code panel read a file into a tab; [source] is `tree`, `quick_open`, `tab`, `definition`, `diagnostic` or `link`. */
  data class EditorFileOpened(val source: String, val readOnly: Boolean, val hasLanguageServer: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_editor_file_opened"
    override val properties get() = mapOf("source" to source, "read_only" to readOnly, "has_language_server" to hasLanguageServer)
  }

  /** A save from the code panel; [outcome] is `saved`, `conflict`, `overwritten` or `failed`. */
  data class EditorFileSaved(val outcome: String) : DesktopTelemetryEvent {
    override val name = "desktop_editor_file_saved"
    override val properties get() = mapOf("outcome" to outcome)
  }

  /**
   * A file tree right-click action; [action] is `new_file`, `new_folder`, `rename`, `duplicate`, `delete`, `copy`, `cut`,
   * `paste`, `copy_path`, `copy_relative_path`, `reveal` or `open_terminal`, [target] `file` or `folder`. A paste also
   * has its [source] (`in_app` or `external`) and a [count] bucket.
   */
  data class EditorFileAction(
    val action: String,
    val target: String,
    val success: Boolean,
    val source: String? = null,
    val count: String? = null,
  ) : DesktopTelemetryEvent {
    override val name = "desktop_editor_file_action"
    override val properties: Map<String, Any> get() =
      mapOf("action" to action, "target" to target, "success" to success, "source" to source, "count" to count)
        .filterValues { it != null }.mapValues { it.value!! }
  }

  /** Quick open closed; [opened] when a file was picked, [searched] when a query was typed. */
  data class QuickOpenUsed(val opened: Boolean, val searched: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_quick_open_used"
    override val properties get() = mapOf("opened" to opened, "searched" to searched)
  }

  // Tray and updates

  /** [action] is `show` or `quit`. */
  data class TrayUsed(val action: String) : DesktopTelemetryEvent {
    override val name = "desktop_tray_used"
    override val properties get() = mapOf("action" to action)
  }

  /** The updater: [stage] is `offered`, `installing` or `failed`; [channel] the feed it follows. */
  data class Update(val stage: String, val channel: String) : DesktopTelemetryEvent {
    override val name = "desktop_update"
    override val properties get() = mapOf("stage" to stage, "channel" to channel)
  }

  // Runtime panel

  /** The embedded web view's runtime finished setting up (it downloads on first use). */
  data class WebEngineReady(val downloaded: Boolean, val success: Boolean) : DesktopTelemetryEvent {
    override val name = "desktop_web_engine_ready"
    override val properties get() = mapOf("downloaded" to downloaded, "success" to success)
  }

  /** DevTools for the session's browser opened in a window of their own. */
  data object DevToolsOpened : DesktopTelemetryEvent {
    override val name = "desktop_devtools_opened"
  }

  companion object {
    /** `0`, `1`, `2-5`, `6+`: how many without how many exactly. */
    fun countBucket(count: Int): String = when {
      count <= 0 -> "0"
      count == 1 -> "1"
      count <= 5 -> "2-5"
      else -> "6+"
    }
  }
}
