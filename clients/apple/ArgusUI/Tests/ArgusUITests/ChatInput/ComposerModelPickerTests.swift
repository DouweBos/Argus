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

  @Test("a running agent with one runner installed stays on it: no tabs, its models only")
  func running() {
    host.runners = host.runners.filter { $0.id == "codex" }
    let picker = composer(starts: false)
    #expect(!picker.offersRunnerTabs)
    #expect(picker.effectiveRunnerId == "codex")
    picker.pickerRunnerId = "gemini"
    #expect(picker.browsedRunnerId == "codex")
    picker.pickerQuery = "o"
    #expect(picker.pickerGroups.map(\.id) == ["codex"])
  }

  @Test("a running agent browses other runners; picking there switches the chat, its own runner sets the model")
  func switchesRunner() async {
    let picker = composer(starts: false)
    #expect(picker.offersRunnerTabs)
    picker.pickerRunnerId = "claude-code"
    #expect(picker.pickerGroups.map(\.id) == ["claude-code"])
    picker.pick(model: "sonnet", runnerId: "claude-code")
    picker.pick(model: "gpt-5.5", runnerId: "codex")
    await settle()
    #expect(host.switches.map(\.runnerId) == ["claude-code"])
    #expect(host.switches.map(\.model) == ["sonnet"])
    #expect(host.models == ["gpt-5.5"])
    #expect(picker.runnerSwitchHint == nil)
  }

  @Test("a switch that waits on the reply says so until the status shows the new runner")
  func deferredSwitch() async throws {
    host.switchDefers = true
    let picker = composer(starts: false)
    picker.pick(model: "default", runnerId: "claude-code")
    await settle()
    #expect(host.switches.first?.model == nil)
    #expect(picker.runnerSwitchHint == "Switches to Claude Code when this reply finishes")
    let json = #"{"agent_id":"a1","session_id":"s1","status":"idle","runner_id":"claude-code"}"#
    host.statusByAgent["a1"] = try JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
    #expect(picker.runnerSwitchHint == nil)
  }

  @Test("a refused switch says why")
  func refusedSwitch() async {
    host.switchError = "Codex isn't signed in."
    let picker = composer(starts: false)
    picker.pick(model: nil, runnerId: "gemini")
    await settle()
    #expect(picker.runnerSwitchError == "Codex isn't signed in.")
    picker.dismissRunnerSwitchError()
    #expect(picker.runnerSwitchError == nil)
  }

  private func settle() async {
    for _ in 0..<10 { await Task.yield() }
  }
}
