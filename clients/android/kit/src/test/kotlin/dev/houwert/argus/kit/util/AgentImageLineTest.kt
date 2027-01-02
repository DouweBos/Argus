package dev.houwert.argus.kit.util

import dev.houwert.argus.kit.util.AgentImageLine.Image
import dev.houwert.argus.kit.util.AgentImageLine.Segment
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class AgentImageLineTest {
  @Test fun imageOnlyLine() {
    assertEquals(listOf(Image("Login screen", "/Users/me/shots/login.png")), AgentImageLine.images("  ![Login screen](/Users/me/shots/login.png)  "))
  }

  @Test fun severalImagesOnOneLine() {
    assertEquals(
      listOf(Image("Before", "/tmp/a.png"), Image("", "/tmp/b.webp")),
      AgentImageLine.images("![Before](/tmp/a.png) ![](/tmp/b.webp)"),
    )
  }

  @Test fun imageMidSentenceStaysText() {
    assertNull(AgentImageLine.images("Here it is: ![shot](/tmp/a.png)"))
    assertNull(AgentImageLine.images("![shot](/tmp/a.png) looks right"))
  }

  @Test fun webUrlStaysText() {
    assertNull(AgentImageLine.images("![logo](https://example.com/logo.png)"))
    assertNull(AgentImageLine.images("![logo](http://example.com/logo.png)"))
    assertNull(AgentImageLine.images("![logo](//example.com/logo.png)"))
    assertNull(AgentImageLine.images("![x](file:///tmp/a.png)"))
    // One web image keeps the whole line text: nothing on it is loaded.
    assertNull(AgentImageLine.images("![a](/tmp/a.png) ![b](https://example.com/b.png)"))
  }

  @Test fun relativePathStaysText() {
    assertNull(AgentImageLine.images("![shot](shots/a.png)"))
    assertNull(AgentImageLine.images("![shot](./a.png)"))
    assertNull(AgentImageLine.images("![shot](../a.png)"))
  }

  @Test fun angleBracketPathWithSpaces() {
    assertEquals(listOf(Image("Shot", "/Users/me/My Shots/a b.png")), AgentImageLine.images("![Shot](</Users/me/My Shots/a b.png>)"))
  }

  @Test fun windowsPaths() {
    assertEquals(listOf(Image("a", """C:\Users\me\a.png""")), AgentImageLine.images("""![a](C:\Users\me\a.png)"""))
    assertEquals(listOf(Image("b", "d:/work/b.jpg")), AgentImageLine.images("![b](d:/work/b.jpg)"))
  }

  @Test fun paragraphSplitsIntoTextAndImageLines() {
    assertEquals(
      listOf(Segment.Text("Here's the login screen:"), Segment.Images(listOf(Image("Login", "/tmp/login.png"))), Segment.Text("Looks right.")),
      AgentImageLine.segments("Here's the login screen:\n![Login](/tmp/login.png)\nLooks right."),
    )
    assertNull(AgentImageLine.segments("No images here.\nNone at all ![x](https://x.dev/a.png)"))
  }

  @Test fun messageImagesSkipFencedCode() {
    val text = "Before:\n\n![a](/tmp/a.png)\n\n```md\n![b](/tmp/b.png)\n```\n\nAfter: see ![c](/tmp/c.png) inline\n\n![d](/tmp/d.png) ![e](/tmp/e.png)"
    assertEquals(listOf("/tmp/a.png", "/tmp/d.png", "/tmp/e.png"), AgentImageLine.imagesIn(listOf(text)).map { it.path })
  }
}
