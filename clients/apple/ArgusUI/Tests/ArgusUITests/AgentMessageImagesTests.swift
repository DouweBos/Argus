import ArgusCore
import ArgusKit
import CoreGraphics
import Testing

@testable import ArgusUI

@MainActor
@Suite("Agent message images")
struct AgentMessageImagesTests {
  let images = [
    MarkdownImageLine.Image(alt: "dark", source: "/w/dark.png"),
    MarkdownImageLine.Image(alt: "light", source: "/w/light.png"),
    MarkdownImageLine.Image(alt: "dark again", source: "/w/dark.png"),
  ]

  @Test("clicking an image opens the viewer at it, paging across the message's images")
  func opensViewerAcrossMessage() {
    let pages = AgentMessageImages.pages(images, at: "/w/light.png")
    #expect(pages.ids == ["/w/dark.png", "/w/light.png"].map { ChatImageCache.localImageId(path: $0) })
    let viewer = ImageViewerState()
    viewer.present(agentKey: "a1", imageIds: pages.ids, at: pages.index)
    #expect(viewer.current == ChatImageCache.localImageId(path: "/w/light.png"))
    #expect(viewer.positionLabel == "2 of 2")
    #expect(viewer.next())
    #expect(viewer.current == ChatImageCache.localImageId(path: "/w/dark.png"))
  }

  @Test("an image fits the width and 220 pt; one not here yet is 240 by 80; a line wraps")
  func layout() {
    #expect(AgentImageLayout.size(natural: CGSize(width: 390, height: 844), width: 600) == CGSize(width: 102, height: 220))
    #expect(AgentImageLayout.size(natural: CGSize(width: 2000, height: 1000), width: 300) == CGSize(width: 300, height: 150))
    #expect(AgentImageLayout.size(natural: CGSize(width: 40, height: 20), width: 600) == CGSize(width: 40, height: 20))
    #expect(AgentImageLayout.size(natural: nil, width: 600) == CGSize(width: 240, height: 80))
    let frames = AgentImageLayout.frames([nil, nil], width: 400)
    #expect(frames[1].origin == CGPoint(x: 0, y: 88))
    #expect(AgentImageLayout.height([nil, nil], width: 600) == 80)
  }
}
