import Foundation

/// A chat for people who don't read code: each turn's tool calls become one
/// friendly line ("Updated your app · Tried it on the iPhone"), the last image
/// the agent looked at, and any decision in plain words. The Swift twin of
/// client-core's `simpleTranscript.ts`, with the same tests.
public enum SimpleTranscript {
  public enum Step: Equatable, Sendable {
    case update
    case install
    /// `platform` is "ios", "android" or nil when the command doesn't say.
    case attempt(platform: String?)
  }

  public enum Item: Identifiable, Sendable {
    /// A user message, or an agent's words with its tool calls stripped.
    case message(RemoteMessage)
    /// The turn's work as one line: what it's doing now, or up to two phrases once done.
    case steps(id: String, working: Bool, labels: [String])
    /// The last image the agent looked at in the turn, usually its own screenshot of the result.
    case image(id: String, imageId: String)
    /// A call waiting on the user; `action` says what it would do, in plain words.
    case decision(id: String, message: RemoteMessage, call: RemoteToolCall, action: String)

    public var id: String {
      switch self {
      case .message(let message): message.id
      case .steps(let id, _, _), .image(let id, _), .decision(let id, _, _, _): id
      }
    }
  }

  private static func regex(_ pattern: String, ignoringCase: Bool = false) -> NSRegularExpression {
    try! NSRegularExpression(pattern: pattern, options: ignoringCase ? [.caseInsensitive] : [])
  }

  private static let install = regex(
    #"\b(?:npx\s+expo\s+install|(?:npm|pnpm|yarn|bun)\s+(?:add|install|i)\s+\S|pod\s+install)"#)
  private static let device = regex(#"\b(?:conductor|simctl|adb|maestro)\b"#)
  private static let android = regex(#"\badb\b|emulator-\d+|android"#, ignoringCase: true)
  private static let ios = regex(
    #"\bsimctl\b|\bios\b|iphone|[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}"#, ignoringCase: true)

  private static func matches(_ regex: NSRegularExpression, _ text: String) -> Bool {
    regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)) != nil
  }

  /// What a call did, in the user's terms; nil for what they needn't hear about (reads, searches, checks).
  public static func step(_ call: RemoteToolCall) -> Step? {
    switch call.name {
    case "Edit", "MultiEdit", "Write", "NotebookEdit": return .update
    default: break
    }
    let command = call.name == "Bash" ? call.input["command"]?.stringValue : nil
    if let command, matches(install, command) { return .install }
    let target: String?
    if call.name.lowercased().contains("conductor") {
      target = (try? JSONEncoder().encode(call.input)).map { String(decoding: $0, as: UTF8.self) } ?? ""
    } else if let command, matches(device, command) {
      target = command
    } else {
      target = nil
    }
    guard let target else { return nil }
    return .attempt(platform: matches(android, target) ? "android" : matches(ios, target) ? "ios" : nil)
  }

  private static func steps(_ calls: [RemoteToolCall]) -> [Step] {
    calls.flatMap { call -> [Step] in
      let children = (call.children ?? []).compactMap { child -> RemoteToolCall? in
        if case .toolUse(let nested) = child { return nested }
        return nil
      }
      return (step(call).map { [$0] } ?? []) + steps(children)
    }
  }

  private static func place(_ platforms: Set<String>) -> String {
    if platforms.contains("ios"), platforms.contains("android") { return "on the iPhone and Android" }
    if platforms.contains("android") { return "on Android" }
    return platforms.contains("ios") ? "on the iPhone" : "on the phone"
  }

  /// "Updated your app", "Tried it on the iPhone": at most two, nothing for a turn that only looked around.
  public static func doneLabels(_ done: [Step]) -> [String] {
    var labels: [String] = []
    if done.contains(.install) {
      labels.append("Added a new building block")
    } else if done.contains(.update) {
      labels.append("Updated your app")
    }
    var tried = false
    var platforms = Set<String>()
    for step in done {
      if case .attempt(let platform) = step {
        tried = true
        if let platform { platforms.insert(platform) }
      }
    }
    if tried { labels.append("Tried it \(place(platforms))") }
    return labels
  }

  /// What the agent is at right now, from its latest step.
  public static func workingLabel(_ latest: Step?) -> String {
    switch latest {
    case .update: "Updating your app"
    case .install: "Adding a new building block"
    case .attempt(let platform): "Trying it \(place(Set(platform.map { [$0] } ?? [])))"
    case nil: "Working on your app"
    }
  }

  /// What a waiting call would do, to ask for it in plain words.
  public static func decisionAction(_ call: RemoteToolCall) -> String {
    switch step(call) {
    case .update: "change your app"
    case .install: "add a new building block"
    case .attempt: "try your app on the phone"
    case nil: "take the next step"
    }
  }

  private static func lastImage(_ calls: [RemoteToolCall]) -> String? {
    var found: String?
    for call in calls where call.name == "Read" {
      for block in call.resultBlocks {
        if case .image(let imageId, _) = block { found = imageId }
      }
    }
    return found
  }

  private static func withNested(_ call: RemoteToolCall) -> [RemoteToolCall] {
    [call] + (call.children ?? []).flatMap { child -> [RemoteToolCall] in
      guard case .toolUse(let nested) = child else { return [] }
      return withNested(nested)
    }
  }

  private static func hasText(_ message: RemoteMessage) -> Bool {
    message.textBlocks.contains { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
  }

  private static func wordsOnly(_ message: RemoteMessage) -> RemoteMessage {
    var words = message
    words.toolCalls = []
    return words
  }

  private static func said(_ message: RemoteMessage) -> [Item] {
    hasText(message) || !(message.images ?? []).isEmpty ? [.message(wordsOnly(message))] : []
  }

  private static func turnItems(
    _ turn: [RemoteMessage], working: Bool, pending: (RemoteToolCall) -> Bool
  ) -> [Item] {
    guard let first = turn.firstIndex(where: { !$0.toolCalls.isEmpty }),
      let last = turn.lastIndex(where: { !$0.toolCalls.isEmpty })
    else {
      let items = turn.flatMap(said)
      guard working else { return items }
      return items + [.steps(id: "steps-\(turn.first?.id ?? "new")", working: true, labels: [workingLabel(nil)])]
    }
    let head = turn[..<first]
    let work = turn[first...last]
    let calls = work.flatMap(\.toolCalls)
    let done = steps(calls)
    // Its opening words often ride on the first call; with nothing said before it, they still show.
    let opening = head.contains(where: hasText) ? [] : said(turn[first])
    let labels = working ? [workingLabel(done.last)] : doneLabels(done)
    var items = head.flatMap(said) + opening
    if !labels.isEmpty { items.append(.steps(id: "steps-\(turn[first].id)", working: working, labels: labels)) }
    for message in work {
      // A sub-agent's decision is its own call's, answered by that call's id.
      for call in message.toolCalls.flatMap(withNested) where pending(call) {
        items.append(.decision(id: "decision-\(call.id)", message: message, call: call, action: decisionAction(call)))
      }
    }
    if let image = lastImage(calls) { items.append(.image(id: "image-\(image)", imageId: image)) }
    return items + turn[(last + 1)...].flatMap(said)
  }

  /// The chat as a non-developer reads it. `agentRunning` makes the newest turn's
  /// line say what's happening; `pending` says which calls wait on the user.
  public static func items(
    _ messages: [RemoteMessage], agentRunning: Bool,
    pending: (RemoteToolCall) -> Bool = { $0.status == .pending || $0.pendingPermission == true }
  ) -> [Item] {
    var items: [Item] = []
    var turn: [RemoteMessage] = []
    func flush(latest: Bool) {
      if !turn.isEmpty || (latest && agentRunning) {
        items += turnItems(turn, working: latest && agentRunning, pending: pending)
      }
      turn = []
    }
    for message in messages where ToolGroups.hasVisibleContent(message) {
      if message.role == .assistant {
        turn.append(message)
      } else {
        flush(latest: false)
        items.append(.message(message))
      }
    }
    flush(latest: true)
    return items
  }
}
