package dev.houwert.argus.core.stores

import kotlin.test.assertEquals
import kotlinx.coroutines.test.runTest
import org.junit.Test

class ProposalCopyCommandTest {
  @Test fun aCopiedCommandCountsAsHandledWithoutAskingTheHost() = runTest {
    val tracked = mutableListOf<StoreEvent>()
    val store = ProposalsStore(HostStore(backgroundScope, HostStoreHooks(track = { tracked += it })))

    store.commandCopied()

    assertEquals(listOf<StoreEvent>(StoreEvent.ProposalHandled(StoreEvent.ProposalAction.CopyCommand)), tracked)
    assertEquals("copy_command", StoreEvent.ProposalAction.CopyCommand.wire)
  }
}
