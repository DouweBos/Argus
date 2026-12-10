package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.sessions.ComposerStart
import dev.houwert.argus.kit.protocol.generated.RemoteAgentCapabilities
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import dev.houwert.argus.kit.protocol.generated.RemoteModelInfo
import dev.houwert.argus.kit.protocol.generated.RemoteRunner
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.Preferences
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ComposerModelPickerTest {
  private val host = FakeComposerHost()
  private val started = mutableListOf<ComposerStart>()
  private val affordances = mutableListOf<ChatInputAffordance>()

  private val claude = listOf(
    RemoteModelInfo("default", "Default (recommended)", "", resolvedModel = "claude-opus-5-5"),
    RemoteModelInfo("claude-opus-5-5", "Opus", ""),
    RemoteModelInfo("claude-sonnet-5-5", "Sonnet", ""),
  )
  private val codex = listOf(RemoteModelInfo("gpt-5.5", "GPT-5.5", ""), RemoteModelInfo("gpt-5.5-mini", "GPT-5.5 mini", ""))

  init {
    host.runners.value = listOf(
      RemoteRunner("claude-code", "Claude Code", isCustom = false, models = emptyList()),
      RemoteRunner("codex", "Codex", isCustom = false, models = emptyList()),
      RemoteRunner("gemini", "Gemini CLI", isCustom = false, models = emptyList()),
      RemoteRunner("amp", "Amp", isCustom = false, models = emptyList(), available = false, unavailableReason = "Not installed"),
    )
    host.startOptionsBySession.value = mapOf("s1" to RemoteAgentCapabilities(claude, emptyList(), emptyList()))
    host.reported = mapOf("codex" to codex)
  }

  private fun start() = ComposerModel(
    null, "s1", host, CoroutineScope(Dispatchers.Unconfined), ComposerStarter("auto") { started += it; true },
    Preferences(InMemoryKeyValueStore()), DraftAttachments(),
  ).also { it.onAffordance = { a -> affordances += a } }

  @Test fun `a start's runner is its pick, else the default, and it offers the tabs`() {
    val composer = start()
    assertEquals("claude-code", composer.effectiveRunnerId)
    assertTrue(composer.offersRunnerTabs)
    assertEquals("Opus 5.5", composer.modelPillTitle)
    composer.setRunner(host.runners.value[1])
    assertEquals("codex", composer.effectiveRunnerId)
    assertEquals(listOf("codex"), host.startOptionLoads)
  }

  private fun live(runnerId: String = "codex"): ComposerModel {
    host.statusByAgent.value = mapOf("a1" to RemoteAgentStatus(agentId = "a1", sessionId = "s1", status = RemoteAgentStatusStatus.running, runnerId = runnerId))
    return ComposerModel("a1", "s1", host, CoroutineScope(Dispatchers.Unconfined), null, Preferences(InMemoryKeyValueStore()), DraftAttachments())
  }

  @Test fun `a running chat offers the tabs and moves to another runner in place`() {
    val composer = live()
    assertEquals("codex", composer.effectiveRunnerId)
    assertTrue(composer.offersRunnerTabs)
    assertEquals(listOf("claude-code", "codex", "gemini"), composer.searchableRunners.map { it.id })

    composer.pickModel("claude-code", "claude-opus-5-5")
    assertEquals(listOf("claude-code" to "claude-opus-5-5"), host.switches)
    assertTrue(host.models.isEmpty())
    assertNull(composer.runnerSwitchHint)
  }

  @Test fun `its own runner's pick only changes the model`() {
    val composer = live()
    composer.pickModel("codex", "gpt-5.5-mini")
    assertEquals(listOf("gpt-5.5-mini"), host.models)
    assertTrue(host.switches.isEmpty())
  }

  @Test fun `a deferred switch says so until the agent is on the new runner`() {
    host.deferSwitch = true
    val composer = live()
    composer.pickModel("gemini", null)
    assertEquals("Switches to Gemini CLI when this reply finishes", composer.runnerSwitchHint)

    host.statusByAgent.value = mapOf("a1" to RemoteAgentStatus(agentId = "a1", sessionId = "s1", status = RemoteAgentStatusStatus.idle, runnerId = "gemini"))
    assertNull(composer.runnerSwitchHint)
  }

  @Test fun `with one available runner a running chat has no tabs`() {
    host.runners.value = host.runners.value.filter { it.id == "codex" || it.id == "amp" }
    assertFalse(live().offersRunnerTabs)
  }

  @Test fun `another runner lists what it reported, and one with none offers its default`() {
    val composer = start()
    assertEquals(claude, composer.runnerModels("claude-code"))
    assertEquals(codex, composer.runnerModels("codex"))
    assertEquals(listOf(ModelPicker.Row(null, "Default model")), ModelPicker.rows(composer.runnerModels("gemini")))
  }

  @Test fun `picking another runner's model sets the runner and the model together`() {
    val composer = start()
    composer.pickModel("codex", "gpt-5.5-mini")
    assertEquals("codex", composer.runner.value?.id)
    assertEquals("gpt-5.5-mini", composer.pickedModel)
    assertEquals(listOf(ChatInputAffordance.RunnerPicked), affordances)
    composer.setText("go"); composer.submit()
    assertEquals("codex", started.single().runnerId)
    assertEquals("gpt-5.5-mini", started.single().model)
  }

  @Test fun `another runner's default model picks the runner alone`() {
    val composer = start()
    composer.setModel("claude-sonnet-5-5")
    composer.pickModel("gemini", null)
    assertEquals("gemini", composer.runner.value?.id)
    assertNull(composer.pickedModel)
  }

  @Test fun `picking in the default runner's tab keeps the runner unpinned`() {
    val composer = start()
    composer.pickModel("claude-code", "claude-sonnet-5-5")
    assertNull(composer.runner.value)
    assertEquals("claude-sonnet-5-5", composer.pickedModel)
    assertTrue(affordances.isEmpty())
  }

  @Test fun `a pick from search is reported as one`() {
    val composer = start()
    composer.pickModel("claude-code", "claude-opus-5-5", fromSearch = true)
    assertEquals(listOf(ChatInputAffordance.ModelSearch), affordances)
  }

  @Test fun `search matches model names across runners, and a runner's name lists all of it`() {
    val composer = start()
    val gpt = composer.modelSearch("5.5 mini")
    assertEquals(listOf("codex"), gpt.map { it.runner.id })
    assertEquals(listOf("GPT-5.5 mini"), gpt.single().rows.map { it.title })

    val byName = composer.modelSearch("codex")
    assertEquals(listOf("GPT-5.5", "GPT-5.5 mini"), byName.single().rows.map { it.title })

    assertEquals(listOf("Default model"), composer.modelSearch("gemini").single().rows.map { it.title })
    assertEquals(listOf("Sonnet 5.5"), composer.modelSearch("SONNET").single().rows.map { it.title })
    // An uninstalled runner can't be picked, so search leaves it out.
    assertTrue(composer.modelSearch("amp").isEmpty())
    assertTrue(composer.modelSearch("nothing like it").isEmpty())
    assertTrue(composer.modelSearch("  ").isEmpty())
  }

  @Test fun `rows go by short names, the default alias by what it runs, marked Default`() {
    val rows = ModelPicker.rows(claude)
    assertEquals(listOf("Opus 5.5", "Opus 5.5", "Sonnet 5.5"), rows.map { it.title })
    assertEquals("Default", rows.first().hint)
    assertNull(rows[1].hint)
  }
}
