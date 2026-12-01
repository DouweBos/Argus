import AppKit
import ArgusCore
import ArgusUI
import Foundation
import SwiftUI
import Testing

@testable import Argus

extension WindowDrivingTests {
  /// A code block too wide for the column scrolls sideways under the wheel,
  /// in a plain text row and in a hosted one, and copies just its code.
  @MainActor
  @Suite(.serialized)
  struct TranscriptCodeBlockInputTests {
    private static let long =
      "const value = await fetch(`/api/items/${id}?include=children,parents,siblings,cousins,ancestors,descendants,friends`);"

    @Test(arguments: ["plain", "hosted"])
    func sidewaysWheelScrollsTheBlock(_ marker: String) async throws {
      let window = try await Self.transcript()
      defer { Self.close(window) }
      let block = try #require(Self.block(marked: marker, in: window))
      let scroll = try #require(Self.transcriptScroll(in: window.contentView))
      let clip = try #require(block.text.enclosingScrollView?.contentView)
      #expect(block.overflows)
      #expect(clip.bounds.minX == 0)
      let point = block.convert(NSPoint(x: block.bounds.midX, y: block.bounds.midY), to: nil)
      // Found by where it sits, whatever SwiftUI's hit-testing says.
      #expect(TranscriptScrollView.codeBlock(in: try #require(scroll.documentView), at: point) === block)
      #expect(scroll.takeWheel(Self.wheel(at: point, in: window, dx: -40)))
      Self.pass(window)
      #expect(clip.bounds.minX == 40)
    }

    @Test func swipeAtTheEdgeIsLeftToTheWindow() async throws {
      let window = try await Self.transcript()
      defer { Self.close(window) }
      let block = try #require(Self.block(marked: "plain", in: window))
      let scroll = try #require(Self.transcriptScroll(in: window.contentView))
      let point = block.convert(NSPoint(x: block.bounds.midX, y: block.bounds.midY), to: nil)
      // Already at its left edge, so a swipe that way is back/forward's, not the block's.
      #expect(!scroll.takeWheel(Self.wheel(at: point, in: window, dx: 40)))
    }

    @Test func verticalWheelStillScrollsTheTranscript() async throws {
      let window = try await Self.transcript()
      defer { Self.close(window) }
      let block = try #require(Self.block(marked: "plain", in: window))
      let scroll = try #require(Self.transcriptScroll(in: window.contentView))
      let clip = try #require(block.text.enclosingScrollView?.contentView)
      let point = block.convert(NSPoint(x: block.bounds.midX, y: block.bounds.midY), to: nil)
      _ = scroll.takeWheel(Self.wheel(at: point, in: window, dx: 0, dy: 40))
      Self.pass(window)
      #expect(clip.bounds.minX == 0)
    }

    @Test func copyButtonCopiesOnlyTheCode() async throws {
      let window = try await Self.transcript()
      defer { Self.close(window) }
      let block = try #require(Self.block(marked: "plain", in: window))
      setenv("ARGUS_TEST_PASTEBOARD", "argus-code-block-copy-tests", 1)
      defer { unsetenv("ARGUS_TEST_PASTEBOARD") }
      let board = TranscriptSystem.pasteboard
      board.clearContents()
      // Out of sight until hovered, but still there for VoiceOver.
      #expect(!block.copyButton.isShown)
      #expect(!block.copyButton.isHiddenOrHasHiddenAncestor && block.copyButton.isAccessibilityElement())
      let middle = NSPoint(x: block.copyButton.frame.midX, y: block.copyButton.frame.midY)
      #expect(block.copyButton.hitTest(middle) == nil)
      #expect(block.copyButton.accessibilityPerformPress())
      #expect(board.string(forType: .string) == "// plain\n\(Self.long)")
    }

    // MARK: Helpers

    private static let viewer = ImageViewerState()

    /// A plain reply and a hosted one (a badge makes it a SwiftUI row), each with a wide block.
    private static func transcript() async throws -> NSWindow {
      func reply(_ id: String, _ marker: String, author: String?) -> [String: Any] {
        var message: [String: Any] = [
          "id": id, "role": "assistant", "timestamp": 2_000, "tool_calls": [],
          "text_blocks": ["Here:\n\n```ts\n// \(marker)\n\(long)\n```\n\nDone."],
        ]
        if let author { message["author"] = author }
        return message
      }
      let json: [[String: Any]] = [
        ["id": "u1", "role": "user", "text_blocks": ["Show me"], "timestamp": 1_000, "tool_calls": []],
        reply("a1", "hosted", author: "helper"),
        reply("a2", "plain", author: nil),
      ]
      let messages = try JSONDecoder().decode([RemoteMessage].self, from: JSONSerialization.data(withJSONObject: json))
      let root = TranscriptView(agentKey: "code-blocks", sessionId: "code-blocks", fixture: messages)
        .environment(HostStore())
        .environment(viewer)
      let window = NSWindow(
        contentRect: NSRect(x: -6000, y: -6000, width: 700, height: 700), styleMask: [.borderless],
        backing: .buffered, defer: false)
      window.contentView = NSHostingView(rootView: root)
      window.orderFrontRegardless()
      for _ in 0..<20 {
        pass(window)
        try await Task.sleep(for: .milliseconds(20))
      }
      return window
    }

    private static func block(marked marker: String, in window: NSWindow) -> TranscriptCodeBlockView? {
      func blocks(_ view: NSView) -> [TranscriptCodeBlockView] {
        (view as? TranscriptCodeBlockView).map { [$0] } ?? view.subviews.flatMap(blocks)
      }
      return (window.contentView.map(blocks) ?? []).first {
        $0.text.string.hasPrefix("// \(marker)") && $0.visibleRect.height > 0
      }
    }

    private static func transcriptScroll(in view: NSView?) -> TranscriptScrollView? {
      guard let view else { return nil }
      return view as? TranscriptScrollView ?? view.subviews.lazy.compactMap { transcriptScroll(in: $0) }.first
    }

    /// A mouse wheel event (no gesture phase) at a window point, as the transcript's monitor sees one.
    private static func wheel(at point: NSPoint, in window: NSWindow, dx: Int32, dy: Int32 = 0) -> NSEvent {
      let cg = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0)!
      cg.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
      cg.setDoubleValueField(.scrollWheelEventPointDeltaAxis1, value: Double(dy))
      cg.setDoubleValueField(.scrollWheelEventPointDeltaAxis2, value: Double(dx))
      // A windowless event carries a screen point; CoreGraphics counts from the top.
      let screen = window.convertPoint(toScreen: point)
      let height = NSScreen.screens.first?.frame.height ?? 0
      cg.location = CGPoint(x: screen.x, y: height - screen.y)
      return NSEvent(cgEvent: cg)!
    }

    /// Gone for good, not just hidden: a live table keeps competing for the
    /// main run loop with the suites after this one.
    private static func close(_ window: NSWindow) {
      window.orderOut(nil)
      window.contentView = nil
    }

    private static func pass(_ window: NSWindow) {
      window.contentView?.layoutSubtreeIfNeeded()
      window.displayIfNeeded()
      RunLoop.main.run(until: Date())
      window.contentView?.layoutSubtreeIfNeeded()
      window.displayIfNeeded()
    }
  }
}
