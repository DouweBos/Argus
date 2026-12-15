package dev.houwert.argus.ui.inbox

import dev.houwert.argus.kit.protocol.generated.RemoteProposal
import dev.houwert.argus.kit.protocol.generated.RemoteProposalCta
import dev.houwert.argus.kit.protocol.generated.RemoteProposalCtaKind
import dev.houwert.argus.kit.protocol.generated.RemoteProposalStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ProposalCtaTest {
  private fun proposal(cta: RemoteProposalCta) = RemoteProposal(
    id = "p", automationId = "a", automationName = "Disk space", runId = "r", title = "t", summary = "", rationale = "",
    confidence = 0.9, cta = cta, status = RemoteProposalStatus.pending, project = null, createdAt = 0.0,
  )

  @Test
  fun aCopyCommandCarriesItsCommand() {
    val cta = RemoteProposalCta(RemoteProposalCtaKind.copyCommand, "Copy Command", force = false, command = "xcrun simctl delete X")
    assertEquals(
      ProposalCardContent.Cta.CopyCommand("Copy Command", "xcrun simctl delete X"),
      ProposalCardContent.from(proposal(cta)).cta,
    )
  }

  @Test
  fun aCopyCommandWithoutACommandHasNoButton() {
    assertNull(ProposalCardContent.cta("copy_command", "Copy Command", url = null, branch = null, force = false, command = null))
    assertNull(ProposalCardContent.cta("copy_command", "Copy Command", url = null, branch = null, force = false, command = "  "))
  }

  @Test
  fun anUnknownKindHasNoButton() {
    assertNull(ProposalCardContent.cta("run_it", "Run", url = null, branch = null, force = false, command = "rm -rf x"))
  }
}
