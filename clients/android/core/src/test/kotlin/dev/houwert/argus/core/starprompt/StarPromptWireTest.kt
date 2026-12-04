package dev.houwert.argus.core.starprompt

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.StarPromptOutcome
import dev.houwert.argus.kit.protocol.generated.StarPromptResponse
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import org.junit.Test

class StarPromptWireTest {
  @Test fun aFallbackToTheRepoPageIsReadWithItsUrl() {
    val response = ProtocolJson.json.decodeFromString(
      StarPromptResponse.serializer(),
      """{"outcome":"opened_repo","url":"https://github.com/DouweBos/Argus","opened":false,"state":{"due":false}}""",
    )
    assertEquals(StarPromptOutcome.openedRepo, response.outcome)
    assertFalse(response.opened)
    assertFalse(response.state.due)
  }
}
