package dev.houwert.argus.desktop.project

import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccount
import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccountAccountType
import kotlin.test.Test
import kotlin.test.assertEquals

class ProjectAccountOptionsTest {
  private fun account(id: String, email: String?, reauth: Boolean = false) =
    RemoteClaudeAccount(id = id, label = id, email = email, needsReauth = reauth, rateLimited = false, accountType = RemoteClaudeAccountAccountType.claudeai)

  @Test
  fun offersSignedInAccountsAfterTheActiveOne() {
    val accounts = listOf(account("work", "w@x.dev"), account("old", "o@x.dev", reauth = true), account("new", null))
    assertEquals(listOf("" to "Use the active account", "work" to "work"), projectAccountOptions(accounts, "").map { it.value to it.label })
  }

  @Test
  fun keepsAnAccountThatIsNotHere() {
    val labels = projectAccountOptions(listOf(account("work", "w@x.dev")), "gone").map { it.label }
    assertEquals(listOf("Use the active account", "work", "Unavailable account"), labels)
  }
}
