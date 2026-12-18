import Foundation

/// One-line summaries for a collapsed tool call, ported from `toolCall.ts`.
public enum ToolCallSummary {
  /// Tools whose summary is a path. Those get head-truncation in the UI —
  /// when a path is too long it is the filename you want to keep.
  public static let pathTools: Set<String> = ["Read", "Edit", "MultiEdit", "Write", "LS"]

  public static func isPathTool(_ name: String) -> Bool { pathTools.contains(name) }

  public static func summary(name: String, input: [String: JSONValue]) -> String {
    func clip(_ s: String, _ n: Int) -> String {
      s.count > n ? String(s.prefix(n)) + "…" : s
    }
    if SecretRequest.isTool(name) { return input["label"]?.stringValue ?? "" }
    switch name {
    case "Read", "Edit", "MultiEdit", "Write":
      return input["file_path"]?.stringValue ?? input["path"]?.stringValue ?? ""
    case "LS":
      return input["path"]?.stringValue ?? "."
    case "Bash":
      return clip(input["command"]?.stringValue ?? "", 60)
    case "Glob", "Grep":
      return input["pattern"]?.stringValue ?? ""
    case "Task", "WebSearch":
      return clip(
        input["description"]?.stringValue ?? input["query"]?.stringValue ?? "", 60)
    case "WebFetch":
      return clip(input["url"]?.stringValue ?? "", 60)
    case "Artifact":
      let action = input["action"]?.stringValue ?? "publish"
      let target = input["file_path"]?.stringValue ?? input["url"]?.stringValue ?? ""
      return target.isEmpty ? action : "\(action) \(clip(target, 60))"
    case askTeammate:
      return clip(input["message"]?.stringValue ?? "", 80)
    case "Agent":
      let type = input["subagent_type"]?.stringValue ?? "agent"
      let description = input["description"]?.stringValue ?? ""
      return description.isEmpty ? type : "\(type): \(clip(description, 80))"
    default:
      return ""
    }
  }

  /// Agent and Task calls run a subagent whose own calls nest under them.
  public static func isSubagent(_ name: String) -> Bool { name == "Agent" || name == "Task" }

  /// Asking a teammate (spec/composites/teammate-mentions.md).
  public static let askTeammate = "mcp__argus__ask_teammate"

  // swiftlint:disable:next force_try
  private static let conversationLink = try! NSRegularExpression(
    pattern: #"\s*\[Conversation with @[^\]]*\]\((argus://teammates/[^)\s]+)\)\s*$"#)

  /// An answered hand-off's conversation: the `argus://` link its result ends with, and the
  /// answer without that line. Nil for any other call, or a hand-off with no link.
  public static func teammateConversation(of call: RemoteToolCall) -> (answer: String, link: String)? {
    guard call.name == askTeammate else { return nil }
    let text = call.resultBlocks.compactMap { block -> String? in
      if case .text(let text) = block { return text }
      return nil
    }.joined(separator: "\n")
    let ns = text as NSString
    guard let match = conversationLink.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)) else {
      return nil
    }
    return (ns.substring(to: match.range.location), ns.substring(with: match.range(at: 1)))
  }

  /// What a call is called in a row: an Agent call goes by its subagent type, a
  /// hand-off by the teammate it asked.
  public static func label(of call: RemoteToolCall) -> String {
    guard call.name == askTeammate else { return label(name: call.name, input: call.input) }
    let handle = (call.input["handle"]?.stringValue ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "@ "))
    // Waiting on a permission prompt is still asking: only an answer, or a failure, ends it.
    return call.status == .done || call.status == .error ? "Asked @\(handle)" : "Asking @\(handle)…"
  }

  public static func label(name: String, input: [String: JSONValue]) -> String {
    if SecretRequest.isTool(name) { return "Secret request" }
    guard name == "Agent" else { return name }
    let type = input["subagent_type"]?.stringValue ?? ""
    return type.isEmpty ? "Agent" : type
  }

  /// A subagent's newest calls for its collapsed preview, and how many came before them.
  public static func subagentPreview(
    _ call: RemoteToolCall, limit: Int = 5
  ) -> (calls: [RemoteToolCall], earlier: Int) {
    let calls = (call.children ?? []).compactMap { child -> RemoteToolCall? in
      if case .toolUse(let nested) = child { return nested }
      return nil
    }
    let shown = Array(calls.suffix(limit))
    return (shown, calls.count - shown.count)
  }
}
