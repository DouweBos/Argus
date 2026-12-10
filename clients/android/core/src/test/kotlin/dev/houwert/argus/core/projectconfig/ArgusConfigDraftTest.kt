package dev.houwert.argus.core.projectconfig

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject

class ArgusConfigDraftTest {
  private fun raw(json: String): Map<String, JsonElement> = Json.parseToJsonElement(json).jsonObject

  @Test
  fun keepsKeysItDoesNotOwn() {
    val file = raw("""{ "future_key": { "a": 1 }, "setup": { "copy": ["x"], "later": true } }""")
    val out = ArgusConfigDraft.from(file).copy(browserUrl = "http://localhost:5173").applied(file)
    assertEquals(file["future_key"], out["future_key"])
    assertEquals(JsonPrimitive(true), out["setup"]!!.jsonObject["later"])
    assertEquals(Json.parseToJsonElement("""["x"]"""), out["setup"]!!.jsonObject["copy"])
    assertEquals(JsonPrimitive("http://localhost:5173"), out["browser_url"])
  }

  @Test
  fun editedKeysAreOnlyTheFieldsChanged() {
    val file = raw("""{ "browser_url": "http://a", "run": [{ "title": "Dev", "command": "pnpm dev" }] }""")
    val initial = ArgusConfigDraft.from(file)
    assertTrue(initial.editedKeys(initial, file).isEmpty())
    val draft = initial.copy(browserUrl = "http://b", singleRuntime = true, icon = "art/icon.png")
    assertEquals(listOf("browser_url", "icon", "single_runtime"), draft.editedKeys(initial, file))
  }

  @Test
  fun roundTripsEveryOwnedField() {
    val file = raw(
      """
      {
        "setup": { "copy": ["node_modules", { "path": ".claude", "exclude": ["projects/**"] }], "symlink": [".env"], "commands": ["pnpm install"] },
        "terminals": [{ "name": "Shell", "dir": "." }],
        "run": [{ "title": "Dev", "command": "pnpm dev", "restartOnRerun": true, "requires": ["Api"] },
                { "title": "Api", "command": "pnpm api", "restartOnRerun": false, "cwd": "api" }],
        "workspace_env": [{ "name": "PORT", "base_value": 1420, "range": 100, "strategy": "sequential" }],
        "related_projects": [{ "path": "../x", "description": "X" }],
        "browser_url": "http://localhost:3000",
        "browser_presets": [{ "id": "kiosk", "width": 1920, "height": 1080, "label": "Kiosk" }],
        "simulator_deeplinks": [{ "label": "P", "url": "app://p" }, { "label": "F", "children": [{ "label": "C", "url": "app://c" }] }],
        "new_agent_workspace": "worktree",
        "auto_continue_on_limit": true,
        "auto_switch_account_on_limit": true,
        "claude_account_id": "work",
        "protected_branches": ["main"],
        "protect_default_branch": true,
        "one_session_per_stack": false,
        "default_base_branch": "staging",
        "single_runtime": true,
        "auto_fetch_minutes": 15,
        "release_note_patterns": [{ "glob": "notes/*.txt", "format": "regex", "labels": [{ "name": "type", "selector": "^T:(.+)$", "tone": "accent" }] }],
        "llm": { "runner": "claude-code", "model": "opus" },
        "tools": { "disabled": ["device-debug"] },
        "automations": { "autonomy_ceiling": "draft", "path_denylist": ["infra/**"], "disabled": ["a"] }
      }
      """,
    )
    assertEquals(file, ArgusConfigDraft.from(file).applied(file))
  }

  @Test
  fun oneSessionPerStackIsOnUntilTurnedOff() {
    val file = raw("{}")
    val draft = ArgusConfigDraft.from(file)
    assertTrue(draft.oneSessionPerStack)
    assertNull(draft.applied(file)["one_session_per_stack"])
    assertEquals(JsonPrimitive(false), draft.copy(oneSessionPerStack = false).applied(file)["one_session_per_stack"])
  }

  @Test
  fun emptySectionsDropAndRetiredKeysGo() {
    val file = raw("""{ "teardown": { "commands": ["docker compose down"] }, "worktree_pool": { "enabled": false, "keep": ["node_modules"] }, "verify": "x" }""")
    val draft = ArgusConfigDraft.from(file)
    assertEquals(listOf("docker compose down"), draft.teardownCommands.map { it.value })
    assertFalse(draft.worktreePoolEnabled)
    val out = draft.copy(teardownCommands = listOf(ArgusConfigDraft.Item("  ")), worktreePoolEnabled = true, worktreePoolKeep = emptyList()).applied(file)
    assertNull(out["teardown"])
    assertNull(out["worktree_pool"])
    assertNull(out["verify"])
  }

  @Test
  fun numbersStayTextAndFillTheirDefaults() {
    val file = raw("""{ "workspace_env": [{ "name": "PORT", "base_value": 3000 }] }""")
    val draft = ArgusConfigDraft.from(file)
    assertEquals("3000", draft.workspaceEnv.single().baseValue)
    val out = draft.copy(workspaceEnv = listOf(ArgusConfigDraft.EnvVar("PORT", "nope"))).applied(file)
    assertEquals(JsonPrimitive(8081), out["workspace_env"]!!.let { Json.parseToJsonElement(it.toString()) }.let { (it as kotlinx.serialization.json.JsonArray)[0].jsonObject["base_value"] })
  }
}
