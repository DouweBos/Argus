import ArgusCore
import Foundation
import Testing

// Same cases as client-core's simpleTranscript.test.ts and :core's SimpleTranscriptTest.
@Suite("Simple transcript")
struct SimpleTranscriptTests {
  private let uuid = "1B2C3D4E-0000-4000-8000-00000000ABCD"

  private func user(_ id: String) -> RemoteMessage {
    RemoteMessage(id: id, role: .user, textBlocks: ["make it orange"])
  }

  private func say(_ id: String, _ text: String, _ calls: [RemoteToolCall] = []) -> RemoteMessage {
    RemoteMessage(id: id, role: .assistant, textBlocks: [text], toolCalls: calls)
  }

  private func work(_ id: String, _ calls: RemoteToolCall...) -> RemoteMessage {
    RemoteMessage(id: id, role: .assistant, textBlocks: [], toolCalls: calls)
  }

  private func call(
    _ id: String, _ name: String, command: String? = nil, image: String? = nil, pending: Bool = false
  ) -> RemoteToolCall {
    let input = command.map { #"{"command":\#(String(decoding: try! JSONEncoder().encode($0), as: UTF8.self))}"# } ?? "{}"
    let blocks = image.map { #"[{"type":"image","image_id":"\#($0)","media_type":"image/png"}]"# } ?? "[]"
    let status = pending ? #""pending","pending_permission":true"# : #""done""#
    let json = #"{"id":"\#(id)","name":"\#(name)","input":\#(input),"result_blocks":\#(blocks),"status":\#(status)}"#
    return try! JSONDecoder().decode(RemoteToolCall.self, from: Data(json.utf8))
  }

  private func bash(_ id: String, _ command: String) -> RemoteToolCall { call(id, "Bash", command: command) }

  private func shape(_ items: [SimpleTranscript.Item]) -> [String] {
    items.map { item in
      switch item {
      case .message(let m):
        "\(m.role.rawValue):\(m.textBlocks.joined())\(m.toolCalls.isEmpty ? "" : "+calls")"
      case .steps(_, let working, let labels): "\(working ? "working" : "done"):\(labels.joined(separator: " | "))"
      case .image(_, let imageId): "image:\(imageId)"
      case .decision(_, _, _, let action): "decision:\(action)"
      }
    }
  }

  @Test("reads edits, installs and device checks; hides the rest")
  func steps() {
    #expect(SimpleTranscript.step(call("1", "Write")) == .update)
    #expect(SimpleTranscript.step(bash("2", "npx expo install expo-haptics")) == .install)
    #expect(SimpleTranscript.step(bash("3", "pnpm add zod")) == .install)
    #expect(
      SimpleTranscript.step(bash("4", "conductor tap-on --device emulator-5554 Roll")) == .attempt(platform: "android"))
    #expect(
      SimpleTranscript.step(bash("5", "conductor take-screenshot --device \(uuid) --output x.png"))
        == .attempt(platform: "ios"))
    #expect(SimpleTranscript.step(bash("6", "conductor capture-ui")) == .attempt(platform: nil))
    #expect(SimpleTranscript.step(call("7", "Read")) == nil)
    #expect(SimpleTranscript.step(call("8", "Grep")) == nil)
    #expect(SimpleTranscript.step(bash("9", "npx tsc --noEmit")) == nil)
    #expect(SimpleTranscript.step(bash("10", "git commit -m 'x'")) == nil)
  }

  @Test("folds a finished turn's calls into one line, keeping every update, its screenshot and the reply")
  func finished() {
    let items = SimpleTranscript.items(
      [
        user("u1"),
        say("a1", "I'll make the button orange."),
        work("a2", call("c1", "Read"), call("c2", "Edit")),
        say("a3", "Checking it on the iPhone.", [bash("c3", "conductor tap-on --device \(uuid) Roll")]),
        work("a4", call("c4", "Read", image: "img-1")),
        say("a5", "Roll is orange now. Give it a tap!"),
      ], agentRunning: false)
    #expect(
      shape(items) == [
        "user:make it orange",
        "assistant:I'll make the button orange.",
        "assistant:Checking it on the iPhone.",
        "done:Updated your app | Tried it on the iPhone",
        "image:img-1",
        "assistant:Roll is orange now. Give it a tap!",
      ])
  }

  @Test("shows each update the agent writes while it works, before the working line")
  func updates() {
    let items = SimpleTranscript.items(
      [
        user("u1"), say("a1", "On it.", [call("c1", "Edit")]),
        say("a2", "Understood: the whole app should be orange.", [call("c2", "Edit")]),
      ], agentRunning: true)
    #expect(
      shape(items) == [
        "user:make it orange", "assistant:On it.", "assistant:Understood: the whole app should be orange.",
        "working:Updating your app",
      ])
  }

  @Test("keeps the opening words that ride on the first call, without the call")
  func opening() {
    let items = SimpleTranscript.items(
      [user("u1"), say("a1", "On it.", [call("c1", "Write")]), say("a2", "Done.")], agentRunning: false)
    #expect(
      shape(items) == ["user:make it orange", "assistant:On it.", "done:Updated your app", "assistant:Done."])
  }

  @Test("says nothing for a turn that only looked around")
  func lookedAround() {
    let items = SimpleTranscript.items(
      [user("u1"), work("a1", call("c1", "Read"), call("c2", "Grep")), say("a2", "It already does that.")],
      agentRunning: false)
    #expect(shape(items) == ["user:make it orange", "assistant:It already does that."])
  }

  @Test("names a new building block over the edits, and both devices")
  func buildingBlock() {
    let items = SimpleTranscript.items(
      [
        user("u1"),
        work(
          "a1", bash("c1", "npx expo install expo-haptics"), call("c2", "Edit"),
          bash("c3", "adb -s emulator-5554 shell am start"),
          bash("c4", "xcrun simctl openurl booted exp://127.0.0.1:8081")),
      ], agentRunning: false)
    #expect(
      shape(items) == ["user:make it orange", "done:Added a new building block | Tried it on the iPhone and Android"])
  }

  @Test("says what the newest turn is doing while the agent works")
  func working() {
    let items = SimpleTranscript.items(
      [
        user("u1"), say("a1", "On it."),
        work("a2", call("c1", "Edit"), bash("c2", "conductor capture-ui --device emulator-5554")),
      ], agentRunning: true)
    #expect(shape(items) == ["user:make it orange", "assistant:On it.", "working:Trying it on Android"])
  }

  @Test("shows the working line before the first call")
  func beforeFirstCall() {
    #expect(
      shape(SimpleTranscript.items([user("u1")], agentRunning: true)) == [
        "user:make it orange", "working:Working on your app",
      ])
    #expect(
      shape(SimpleTranscript.items([user("u1"), say("a1", "On it.")], agentRunning: true)) == [
        "user:make it orange", "assistant:On it.", "working:Working on your app",
      ])
  }

  @Test("only the newest turn works")
  func newestWorks() {
    let items = SimpleTranscript.items(
      [user("u1"), work("a1", call("c1", "Edit")), say("a2", "Done."), user("u2")], agentRunning: true)
    #expect(
      shape(items) == [
        "user:make it orange", "done:Updated your app", "assistant:Done.", "user:make it orange",
        "working:Working on your app",
      ])
  }

  @Test("asks for a waiting call in plain words")
  func decision() {
    let items = SimpleTranscript.items(
      [user("u1"), work("a1", call("c1", "Edit", pending: true))], agentRunning: true)
    #expect(shape(items) == ["user:make it orange", "working:Updating your app", "decision:change your app"])
  }
}
