package dev.houwert.argus.ui.transcript

import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import java.net.URI
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class MessageAuthorBadgeTest {
  @Test
  fun decodesWhoSentAMessageAndWhereFrom() {
    val message = ProtocolJson.json.decodeFromString(
      RemoteMessage.serializer(),
      """{"id":"m1","role":"user","text_blocks":["fix it"],"tool_calls":[],
         "author":"Ada (Slack)","author_url":"https://acme.slack.com/archives/C1/p1"}""",
    )
    assertEquals("Ada (Slack)", message.author)
    assertEquals("https://acme.slack.com/archives/C1/p1", message.authorUrl)
  }

  @Test
  fun linksOnlyToWebPages() {
    assertNotNull(messageSourceLink("https://acme.slack.com/archives/C1/p1"))
    assertNotNull(messageSourceLink("http://linear.app/x/ENG-1"))
    assertNull(messageSourceLink("javascript:alert(1)"))
    assertNull(messageSourceLink("file:///etc/passwd"))
    assertNull(messageSourceLink(""))
    assertNull(messageSourceLink(null))
  }

  @Test
  fun namesWhereALinkPoints() {
    assertEquals(MessageSourceKind.Slack, MessageSourceKind.of(URI("https://acme.slack.com/archives/C1/p1")))
    assertEquals(MessageSourceKind.Linear, MessageSourceKind.of(URI("https://linear.app/acme/issue/ENG-1#comment-1")))
    assertEquals(MessageSourceKind.Other, MessageSourceKind.of(URI("https://notslack.com/x")))
  }
}
