import Testing
@testable import ArgusKit

@Suite("Agent message image lines")
struct AgentImageLineTests {
  typealias Image = MarkdownImageLine.Image

  @Test("a line of only an image draws it")
  func imageOnlyLine() {
    #expect(AgentImageLine.images(in: "![Home screen](/tmp/shot.png)") == [Image(alt: "Home screen", source: "/tmp/shot.png")])
    #expect(AgentImageLine.images(in: "  ![](/a/b.jpg)  ") == [Image(alt: "", source: "/a/b.jpg")])
  }

  @Test("several images on one line draw in a row")
  func severalImages() {
    #expect(
      AgentImageLine.images(in: "![before](/w/before.png) ![after](/w/after.png \"After\")")
        == [Image(alt: "before", source: "/w/before.png"), Image(alt: "after", source: "/w/after.png")])
  }

  @Test("an image mid-sentence stays text")
  func midSentence() {
    #expect(AgentImageLine.images(in: "Here it is ![shot](/tmp/shot.png) as you asked") == nil)
    #expect(AgentImageLine.images(in: "![shot](/tmp/shot.png) looks right") == nil)
    #expect(AgentImageLine.segments("See ![shot](/tmp/shot.png) here") == nil)
  }

  @Test("an http image stays a link and is never loaded")
  func httpURL() {
    #expect(AgentImageLine.images(in: "![x](https://example.com/x.png)") == nil)
    #expect(AgentImageLine.images(in: "![x](http://example.com/x.png)") == nil)
    #expect(AgentImageLine.images(in: "![x](//example.com/x.png)") == nil)
    // One web image keeps the whole line text.
    #expect(AgentImageLine.images(in: "![a](/tmp/a.png) ![b](https://example.com/b.png)") == nil)
  }

  @Test("a relative or other-scheme path stays text")
  func relativePath() {
    #expect(AgentImageLine.images(in: "![x](docs/shot.png)") == nil)
    #expect(AgentImageLine.images(in: "![x](./shot.png)") == nil)
    #expect(AgentImageLine.images(in: "![x](~/shot.png)") == nil)
    #expect(AgentImageLine.images(in: "![x](file:///tmp/shot.png)") == nil)
  }

  @Test("an angle-bracketed path may hold spaces; Windows drive paths count")
  func angleBrackets() {
    #expect(
      AgentImageLine.images(in: "![shot](</Users/me/My Shots/home screen.png>)")
        == [Image(alt: "shot", source: "/Users/me/My Shots/home screen.png")])
    #expect(AgentImageLine.images(in: "![w](C:\\work\\shot.png)") == [Image(alt: "w", source: "C:\\work\\shot.png")])
    #expect(AgentImageLine.images(in: "![w](C:/work/shot.png)") == [Image(alt: "w", source: "C:/work/shot.png")])
  }

  @Test("a paragraph splits around its image lines")
  func segments() {
    #expect(
      AgentImageLine.segments("Before\n![a](/tmp/a.png)\nafter one\nafter two")
        == [
          .text("Before"), .images([Image(alt: "a", source: "/tmp/a.png")], line: "![a](/tmp/a.png)"),
          .text("after one\nafter two"),
        ])
  }

  @Test("fenced code never becomes images")
  func fences() {
    let markdown = "Done.\n\n![a](/tmp/a.png)\n\n```md\n![b](/tmp/b.png)\n```\n\nText\n![c](/tmp/c.png)"
    #expect(AgentImageLine.all(in: markdown).map(\.source) == ["/tmp/a.png", "/tmp/c.png"])
  }

  @Test("a README keeps relative and web images")
  func readme() {
    #expect(
      MarkdownImageLine.images(in: "![CI](https://x/badge.svg) ![shot](docs/shot.png \"Home\")")
        == [Image(alt: "CI", source: "https://x/badge.svg"), Image(alt: "shot", source: "docs/shot.png")])
    #expect(MarkdownImageLine.images(in: "plain text") == nil)
  }
}
