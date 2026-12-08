package dev.houwert.argus.core.stores

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.core.support.attach
import dev.houwert.argus.core.support.string
import dev.houwert.argus.kit.protocol.generated.GithubIssue
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Test

class GithubIssuesTest {
  private val issue = GithubIssue(42, "Crash on share", "https://github.com/acme/app/issues/42", listOf("bug", "android"), null, "2026-12-01")

  private fun TestScope.store(): Pair<HostStore, FakeBackend> {
    val backend = FakeBackend()
    val store = HostStore(backgroundScope)
    attach(store, backend)
    return store to backend
  }

  @Test fun aProjectOffGithubHasNoIssuesAndNoSource() = runTest {
    val (store, backend) = store()
    backend.reply(Methods.GithubIssues, """{"available":false,"issues":[]}""")
    assertNull(store.githubIssues("/r", ""))
    assertEquals(emptyList(), store.issueSources("/r"))
  }

  @Test fun aGithubProjectOffersItsIssues() = runTest {
    val (store, backend) = store()
    backend.reply(Methods.GithubIssues, """{"available":true,"issues":[]}""")
    store.loadGithubIssueAvailability("/r")
    assertEquals(listOf(IssueSource.Github), store.issueSources("/r"))
    store.githubIssues("/r", " #42 ")
    assertEquals("#42", backend.params(Methods.GithubIssues)?.string("query"))
  }

  @Test fun aGithubIssueStartsOnItsNumber() = runTest {
    val (store, backend) = store()
    backend.reply(Methods.SessionsCreate, """{"session":{"id":"s-2","kind":"worktree","branch":"42-crash-on-share","description":"","path":"/r/wt","repo_root":"/r","status":"initializing"}}""")
    store.startFromIssues(listOf(PickedIssue.Github(issue)), "/r", prompt = "be careful")
    val create = backend.params(Methods.SessionsCreate)
    assertEquals("#42", create?.string("github_issue"))
    assertNull(create?.string("linear_issue"))
    assertEquals("be careful", create?.string("prompt"))
    assertEquals("#42 · bug · android", PickedIssue.Github(issue).subtitle)
  }
}
