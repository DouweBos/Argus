package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.decode
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.canPause
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.isPaused
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import org.junit.Test

class PauseSessionTest {
  private fun session(extra: String = "") = decode(
    RemoteSession.serializer(),
    """{"id":"s-1","kind":"worktree","branch":"feat","repo_root":"/r","status":"ready"$extra}""",
  )

  @Test fun aRefusedPauseHandsBackEveryReason() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(
      Methods.SessionsPause,
      """{"accepted":false,"refusals":[{"reason":"uncommitted","message":"2 files have uncommitted changes"},{"reason":"unpushed","message":"1 commit isn't pushed yet"}]}""",
    )
    attach(store, backend)

    val outcome = store.pauseSession(session())
    assertEquals(PauseOutcome.Refused(listOf("2 files have uncommitted changes", "1 commit isn't pushed yet")), outcome)
    assertEquals("s-1", backend.params(Methods.SessionsPause)?.string("session_id"))
    assertEquals(0, backend.count(Methods.SessionsList))
    assertNull(store.lastError.value)
  }

  @Test fun anAcceptedPauseReloadsTheList() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.SessionsPause, """{"accepted":true,"refusals":[]}""")
    backend.reply(Methods.SessionsList, """{"sessions":[]}""")
    attach(store, backend)

    assertEquals(PauseOutcome.Accepted, store.pauseSession(session()))
    assertTrue(backend.count(Methods.SessionsList) > 0)
  }

  @Test fun aResumeThatFailsSaysWhyOnTheBanner() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.fail(Methods.SessionsResume)
    attach(store, backend)

    assertFalse(store.resumeSession(session(""","availability":"unavailable","paused_at":1""")))
    assertNotNull(store.lastError.value)
  }

  @Test fun aResumeThatStartsReloadsTheList() = runTest {
    val store = HostStore(backgroundScope)
    val backend = FakeBackend()
    backend.reply(Methods.SessionsResume, """{"accepted":true}""")
    backend.reply(Methods.SessionsList, """{"sessions":[]}""")
    attach(store, backend)

    assertTrue(store.resumeSession(session(""","availability":"unavailable","paused_at":1""")))
    assertEquals("s-1", backend.params(Methods.SessionsResume)?.string("session_id"))
  }

  @Test fun onlyAWorktreeOfItsOwnThatIsntPausedOrMovingCanPause() {
    assertTrue(session().canPause)
    assertFalse(session(""","cross_project_of":"s-0"""").canPause)
    assertFalse(session(""","pause_transition":"pausing"""").canPause)
    val paused = session(""","availability":"unavailable","paused_at":1""")
    assertTrue(paused.isPaused)
    assertFalse(paused.canPause)
    // A disconnected drive is unavailable but not paused.
    assertFalse(session(""","availability":"unavailable","unavailable_volume":"Ext"""").isPaused)
  }
}
