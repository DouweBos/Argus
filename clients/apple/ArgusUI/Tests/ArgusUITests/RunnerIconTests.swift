import ArgusCore
import ArgusKit
import SwiftUI
import Testing

@testable import ArgusUI

@Suite struct RunnerIconTests {
  private func bounds(_ d: String) -> CGRect? { SVGPathData.path(d)?.boundingRect }

  @Test func parsesCompactNumbersAndRelativeCommands() throws {
    let rect = try #require(bounds("M0 0l.5.5-1-1zm2 2h1v1H2z"))
    #expect(rect.minX == -0.5 && rect.maxX == 3 && rect.maxY == 3)
  }

  @Test func drawsArcsThroughTheirSweep() throws {
    let rect = try #require(bounds("M0 0A1 1 0 0 1 2 0"))
    #expect(abs(rect.minY + 1) < 0.01 && abs(rect.maxY) < 0.01 && abs(rect.width - 2) < 0.01)
    let flags = try #require(bounds("M0 0a1 1 0 012 0"))
    #expect(abs(flags.minY + 1) < 0.01)
  }

  @Test func reflectsSmoothCurves() throws {
    #expect(bounds("M0 0C0 1 1 1 1 0S2 -1 2 0") != nil)
    #expect(bounds("M0 0Q1 1 2 0T4 0") != nil)
  }

  @Test func refusesMalformedData() {
    #expect(SVGPathData.path("M0 0L") == nil)
    #expect(SVGPathData.path("M0 0X1 1") == nil)
  }

  @Test func everyGalleryMarkParsesInsideItsViewBox() throws {
    for id in ["claude-code", "codex", "gemini", "antigravity", "kiro", "opencode", "cursor", "grok", "copilot",
      "qwen", "kimi", "goose", "droid", "deepseek"]
    {
      let record = try #require(GalleryFixtures.runnerIconRecord(id), "\(id)")
      let data = try JSONSerialization.data(withJSONObject: record)
      let mark = try JSONDecoder().decode(RunnerMark.self, from: data)
      let shapes = try #require(RunnerMarkShapes.shapes(for: mark), "\(id)")
      let box = CGRect(x: mark.minX, y: mark.minY, width: mark.width, height: mark.height)
      for shape in shapes {
        let rect = shape.path.boundingRect
        let slack = max(box.width, box.height) * 0.05
        #expect(box.insetBy(dx: -slack, dy: -slack).contains(rect), "\(id) \(rect) outside \(box)")
      }
    }
  }

  @Test func everyRegistryFixtureMarkParses() throws {
    for (id, json) in GalleryFixtures.registryIconJSON {
      let mark = try JSONDecoder().decode(RunnerMark.self, from: Data(json.utf8))
      #expect(RunnerMarkShapes.shapes(for: mark) != nil, "\(id)")
    }
  }
}
