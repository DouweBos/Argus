import ArgusCore
import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@MainActor
@Suite("Composer model picker")
struct ComposerModelPickerTests {
  private let host = FakeComposerHost()

  init() throws {
    host.runners = try [
      runner("claude-code", "Claude Code", reported: [("default", "claude-opus-5-5"), ("sonnet", "claude-sonnet-5-5")]),
      runner("codex", "Codex", reported: [("gpt-5.5", nil)]),
      runner("gemini", "Gemini CLI", reported: []),
      runner("kiro", "Kiro", reported: [], available: false),
    ]
  }

  private func runner(
    _ id: String, _ name: String, reported: [(String, String?)], available: Bool = true
  ) throws -> RemoteRunner {
    let models = reported.map { value, resolved in
      #"{"value":"\#(value)","displayName":"\#(value.uppercased())","description":""\#(resolved.map { #","resolvedModel":"\#($0)""# } ?? "")}"#
    }
    let json = #"{"id":"\#(id)","display_name":"\#(name)","is_custom":false,"models":[],"available":\#(available),"reported_models":[\#(models.joined(separator: ","))]}"#
    return try JSONDecoder().decode(RemoteRunner.self, from: Data(json.utf8))
  }

  private func composer(starts: Bool = true) -> ComposerModel {
    if !starts {
      let json = #"{"agent_id":"a1","session_id":"s1","status":"idle","runner_id":"codex"}"#
      host.statusByAgent["a1"] = try? JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
    }
    return ComposerModel(
      agentId: "a1", sessionId: "s1", host: host,
      starter: starts ? ComposerStarter(defaultMode: "auto") { _ in true } : nil, style: .desktop,
      preferences: Preferences(suiteName: "picker-\(UUID().uuidString)"))
  }

  @Test("short names drop the family; the default alias reads as the model it runs")
  func names() throws {
    #expect(ModelName.short("Claude Opus 5.5") == "Opus 5.5")
    #expect(ModelName.short("GPT-5.5") == "GPT-5.5")
    let picker = composer()
    let first = try #require(picker.pickerGroups.first?.models.first)
    #expect(ModelPicker.title(first) == "Opus 5.5")
    #expect(ModelPicker.hint(first) == "Default")
    #expect(picker.pillModelLabel == "Opus 5.5")
    #expect(picker.effectiveRunner?.id == "claude-code")
  }

  @Test("a start browses another runner's tab without switching to it")
  func browse() {
    let picker = composer()
    #expect(picker.offersRunnerTabs)
    picker.pickerRunnerId = "codex"
    #expect(picker.pickerGroups.map(\.id) == ["codex"])
    #expect(picker.pickerGroups.first?.models.map(\.value) == ["gpt-5.5"])
    #expect(picker.runner == nil)
  }

  @Test("a model from another runner's tab picks the runner and the model together")
  func pickAcross() {
    var affordances: [ChatInputAffordance] = []
    let picker = composer()
    picker.onAffordance = { affordances.append($0) }
    picker.pick(model: "gpt-5.5", runnerId: "codex")
    #expect(picker.runner?.id == "codex")
    #expect(picker.pickedModel == "gpt-5.5")
    #expect(affordances == [.runnerPicked])
    picker.pick(model: nil, runnerId: "gemini")
    #expect(picker.runner?.id == "gemini" && picker.pickedModel == nil)
  }

  @Test("a model on the default runner's tab keeps following the default runner")
  func pickDefault() {
    let picker = composer()
    picker.pick(model: "sonnet", runnerId: "claude-code")
    #expect(picker.runner == nil)
    #expect(picker.pickedModel == "sonnet")
  }

  @Test("a search lists matching models under each installed runner, or a runner whose name matches")
  func search() {
    var affordances: [ChatInputAffordance] = []
    let picker = composer()
    picker.onAffordance = { affordances.append($0) }
    picker.pickerQuery = "5.5"
    #expect(picker.pickerGroups.map(\.id) == ["claude-code", "codex"])
    picker.pickerQuery = "gem"
    #expect(picker.pickerGroups.map(\.id) == ["gemini"])
    picker.pickerQuery = "kiro"
    #expect(picker.pickerGroups.isEmpty)
    picker.pickerQuery = "gpt"
    picker.pick(model: "gpt-5.5", runnerId: "codex")
    #expect(affordances == [.runnerPicked, .modelSearch])
    picker.resetModelPicker()
    #expect(picker.pickerQuery.isEmpty && picker.pickerRunnerId == nil)
  }

  @Test("a running agent stays on its runner: no tabs, its models only")
  func running() {
    let picker = composer(starts: false)
    #expect(!picker.offersRunnerTabs)
    #expect(picker.effectiveRunnerId == "codex")
    picker.pickerRunnerId = "gemini"
    #expect(picker.browsedRunnerId == "codex")
    picker.pickerQuery = "o"
    #expect(picker.pickerGroups.map(\.id) == ["codex"])
  }
}
