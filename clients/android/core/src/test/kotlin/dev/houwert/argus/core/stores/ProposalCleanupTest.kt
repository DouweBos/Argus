package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Test

/** A `delete_paths` proposal: the preview its confirmation reads, and the deletion's failure kept for the dialog. */
class ProposalCleanupTest {
  private fun TestScope.attached(): Pair<ProposalsStore, FakeBackend> {
    val host = HostStore(backgroundScope)
    val backend = FakeBackend()
    attach(host, backend)
    backend.reply(Methods.ProposalsList, """{"proposals":[]}""")
    return ProposalsStore(host) to backend
  }

  @Test fun thePreviewAsksForThatProposalAndKeepsWhatIsGoneAndRefused() = runTest {
    val (store, backend) = attached()
    backend.reply(
      Methods.ProposalsCleanupPreview,
      """{"entries":[{"path":"~/Work/a/.cache","bytes":35700000000},{"path":"~/old.avd","bytes":null}],""" +
        """"total_bytes":35700000000,"refusals":[{"path":"","reason":"The proposal is no longer pending."}]}""",
    )

    val preview = store.previewCleanup("p1").getOrThrow()

    assertEquals("p1", backend.params(Methods.ProposalsCleanupPreview)?.string("proposal_id"))
    assertEquals(listOf(35_700_000_000.0, null), preview.entries.map { it.bytes })
    assertEquals(35_700_000_000.0, preview.totalBytes)
    assertEquals("", preview.refusals.single().path)
  }

  @Test fun aFailedPreviewIsAFailureNotABanner() = runTest {
    val (store, backend) = attached()
    backend.fail(Methods.ProposalsCleanupPreview)

    assertTrue(store.previewCleanup("p1").isFailure)
    assertNull(store.error.value)
  }

  @Test fun anInlineCleanupHandsItsFailureBackInsteadOfTheBanner() = runTest {
    val (store, backend) = attached()
    backend.fail(Methods.ProposalsPerformCleanup)

    assertEquals("scripted failure", store.performCleanup("p1", inline = true))
    assertNull(store.error.value)
    assertTrue(store.busy.value.isEmpty())
  }

  @Test fun aDoneCleanupAnswersNull() = runTest {
    val (store, backend) = attached()
    backend.reply(Methods.ProposalsPerformCleanup, """{"proposal_id":"p1"}""")

    assertNull(store.performCleanup("p1", inline = true))
    assertEquals("p1", backend.params(Methods.ProposalsPerformCleanup)?.string("proposal_id"))
  }
}
