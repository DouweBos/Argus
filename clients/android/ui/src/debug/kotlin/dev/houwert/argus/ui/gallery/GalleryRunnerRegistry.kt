package dev.houwert.argus.ui.gallery

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import dev.houwert.argus.core.settings.RunnerRegistrySections
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryAgent
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryDistribution
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryInstalled
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryStatus
import dev.houwert.argus.ui.components.TextInput
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.settings.RunnerRegistryGroups

@Composable
internal fun RunnerRegistryStories() {
  Story("ACP Registry") {
    var query by remember { mutableStateOf("") }
    ThemedTextField(query, { query = it }, "Search the registry", input = TextInput.Code)
    RunnerRegistryGroups(RunnerRegistrySections(GalleryRegistry.agents, query), offline = false, canManage = true, searching = query.isNotBlank())
  }
  Story("ACP Registry, monitor only and offline") {
    RunnerRegistryGroups(RunnerRegistrySections(GalleryRegistry.agents), offline = true, canManage = false, searching = false)
  }
}

/** A dozen registry agents: one added, one with an update, one failed install, one unverified, two built in. */
private val REGISTRY_ALIASES = mapOf("amp" to "amp-acp", "pi" to "pi-acp")

internal object GalleryRegistry {
  private val npx = RunnerRegistryDistribution.npx
  private val binary = RunnerRegistryDistribution.binary

  private fun agent(
    id: String,
    name: String,
    version: String,
    description: String,
    distribution: RunnerRegistryDistribution? = npx,
    license: String? = "Apache-2.0",
    installed: RunnerRegistryInstalled? = null,
    updateAvailable: Boolean = false,
    status: RunnerRegistryStatus = RunnerRegistryStatus.idle,
    error: String? = null,
    unverified: Boolean = false,
    builtIn: String? = null,
  ) = RunnerRegistryAgent(
    id = id, name = name, version = version, description = description,
    repository = "https://github.com/example/$id", license = license, authors = listOf(name),
    mark = builtIn?.let { galleryRunnerIcons[it] } ?: galleryRegistryIcons[REGISTRY_ALIASES[id] ?: id],
    distribution = distribution, unverified = unverified, builtInRunnerId = builtIn, installed = installed,
    updateAvailable = updateAvailable, status = status, error = error,
  )

  val agents = listOf(
    agent("amp", "Amp", "0.9.4", "Frontier coding agent with subagents, oracle reviews and shared threads.", license = "MIT"),
    agent("auggie", "Auggie", "0.6.2", "Context engine-backed coding agent that indexes your whole codebase."),
    agent("cline", "Cline", "3.41.0", "Autonomous coding agent that plans, edits files and runs commands with your approval."),
    agent("codex-acp", "Codex ACP", "0.4.1", "An ACP adapter for the Codex CLI.", distribution = binary),
    agent("crow-cli", "Crow CLI", "0.2.0", "A small, hackable coding agent written in Python.", distribution = RunnerRegistryDistribution.uvx, license = "MIT"),
    agent("devin", "Devin", "1.3.0", "Cloud software engineer, from your terminal.", distribution = null, license = null),
    agent(
      "harn", "Harn", "0.8.0", "A deterministic agent harness with replayable runs.", distribution = binary,
      status = RunnerRegistryStatus.failed, error = "The download's checksum doesn't match the registry's, so Argus didn't install it.",
    ),
    agent("junie", "Junie", "252.1.0", "The coding agent from the makers of IntelliJ IDEA.", distribution = binary),
    agent("kilo", "Kilo", "4.2.3", "Open-source agentic engineering platform with orchestrator mode.", license = "MIT"),
    agent(
      "mistral-vibe", "Mistral Vibe", "3.2.1", "Mistral's command-line coding assistant, powered by Devstral.", distribution = binary,
      installed = RunnerRegistryInstalled("3.2.0", "acp-mistral-vibe", binary), updateAvailable = true,
    ),
    agent(
      "pi", "Pi", "0.42.0", "A minimal, extensible coding agent harness.", license = "MIT",
      installed = RunnerRegistryInstalled("0.42.0", "acp-pi", npx),
    ),
    agent("stakpak", "Stakpak", "0.3.7", "DevOps agent for infrastructure code, secrets and deployments.", distribution = binary, unverified = true),
    agent("gemini", "Gemini CLI", "0.21.0", "Google's open-source AI agent.", builtIn = "gemini"),
    agent("goose", "goose", "1.16.0", "An open-source, extensible AI agent.", distribution = binary, builtIn = "goose"),
  )
}
