package dev.houwert.argus.core.settings

import dev.houwert.argus.kit.protocol.generated.RunnerRegistryAgent
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryDistribution
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryInstalled
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryListing
import dev.houwert.argus.kit.protocol.generated.RunnerRegistryStatus
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RunnerRegistryTest {
  private fun agent(
    id: String,
    name: String = id.replaceFirstChar { it.uppercase() },
    description: String = "An agent",
    distribution: RunnerRegistryDistribution? = RunnerRegistryDistribution.npx,
    installed: String? = null,
    updateAvailable: Boolean = false,
    status: RunnerRegistryStatus = RunnerRegistryStatus.idle,
    builtIn: String? = null,
    license: String? = "MIT",
  ) = RunnerRegistryAgent(
    id = id, name = name, version = "1.1", description = description, license = license, authors = emptyList(),
    distribution = distribution, unverified = false, builtInRunnerId = builtIn,
    installed = installed?.let { RunnerRegistryInstalled(it, "acp-$id", distribution ?: RunnerRegistryDistribution.npx) },
    updateAvailable = updateAvailable, status = status,
  )

  @Test fun picksOneActionPerState() {
    assertEquals(RunnerRegistryAction.Add, agent("a").registryAction)
    assertEquals(RunnerRegistryAction.Unavailable, agent("a", distribution = null).registryAction)
    assertEquals(RunnerRegistryAction.Remove, agent("a", installed = "1.1").registryAction)
    assertEquals(RunnerRegistryAction.Update, agent("a", installed = "1.0", updateAvailable = true).registryAction)
    assertEquals(RunnerRegistryAction.Installing, agent("a", status = RunnerRegistryStatus.installing).registryAction)
    assertEquals(RunnerRegistryAction.Installing, agent("a", installed = "1.0", updateAvailable = true, status = RunnerRegistryStatus.installing).registryAction)
    assertEquals(RunnerRegistryAction.Retry, agent("a", status = RunnerRegistryStatus.failed).registryAction)
  }

  @Test fun retriesWhatFailed() {
    assertFalse(agent("a", status = RunnerRegistryStatus.failed).retriesUpdate)
    assertTrue(agent("a", installed = "1.0", status = RunnerRegistryStatus.failed).retriesUpdate)
  }

  @Test fun removesOnlyWhatIsInstalledAndSettled() {
    assertFalse(agent("a").canRemove)
    assertTrue(agent("a", installed = "1.0", updateAvailable = true).canRemove)
    assertFalse(agent("a", installed = "1.0", status = RunnerRegistryStatus.installing).canRemove)
  }

  @Test fun labelsVersionAndHowItRuns() {
    assertEquals("1.1", agent("a").versionLabel)
    assertEquals("1.1", agent("a", installed = "1.1").versionLabel)
    assertEquals("1.0 → 1.1", agent("a", installed = "1.0", updateAvailable = true).versionLabel)
    assertEquals("MIT · npx", agent("a").metaLine)
    assertEquals("Binary", agent("a", distribution = RunnerRegistryDistribution.binary, license = null).metaLine)
    assertEquals("MIT", agent("a", distribution = null).metaLine)
  }

  @Test fun hidesBuiltInsAndSplitsByName() {
    val sections = RunnerRegistrySections(
      listOf(
        agent("pi", installed = "0.4"),
        agent("zed", status = RunnerRegistryStatus.installing),
        agent("amp"),
        agent("cline", distribution = null),
        agent("gemini", builtIn = "gemini"),
        agent("goose", builtIn = "goose", installed = "1.0"),
      ),
    )
    assertEquals(2, sections.builtInCount)
    assertEquals(listOf("pi", "zed"), sections.added.map { it.id })
    assertEquals(listOf("amp", "cline"), sections.available.map { it.id })
    assertTrue(sections.anyInstalling)
    assertFalse(RunnerRegistrySections(listOf(agent("a"))).anyInstalling)
  }

  @Test fun searchesNameDescriptionAndId() {
    val agents = listOf(
      agent("codex-acp", name = "Codex ACP"),
      agent("vibe", name = "Mistral Vibe", description = "Terminal coding agent"),
      agent("pi", name = "Pi", description = "Minimal harness"),
    )
    assertEquals(listOf("codex-acp"), RunnerRegistrySections(agents, "codex").available.map { it.id })
    assertEquals(listOf("vibe"), RunnerRegistrySections(agents, " TERMINAL ").available.map { it.id })
    assertEquals(listOf("vibe"), RunnerRegistrySections(agents, "vibe").available.map { it.id })
    assertTrue(RunnerRegistrySections(agents, "nothing").isEmpty)
  }

  @Test fun replacesTheAgentAnActionReturned() {
    val listing = RunnerRegistryListing(listOf(agent("a"), agent("b")), fetchedAt = 0.0, offline = false)
    val added = agent("a", status = RunnerRegistryStatus.installing)
    assertEquals(listOf(added, agent("b")), RunnerRegistrySections.replacing(listing, "a", added).agents)
    assertEquals(listOf(agent("b")), RunnerRegistrySections.replacing(listing, "a", null).agents)
  }
}
