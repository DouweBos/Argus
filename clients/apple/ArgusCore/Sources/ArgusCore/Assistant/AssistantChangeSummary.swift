import ArgusKit
import Foundation

/// What an assistant change tool did to settings, an automation or a teammate,
/// read from its tool result, in the words its card shows: "Theme: Dark → Light".
public struct AssistantChangeSummary: Equatable, Sendable {
  public struct Row: Equatable, Sendable, Identifiable {
    public let key: String
    public let label: String
    /// Nil when the change has no previous value to show (a new automation's schedule).
    public let before: String?
    /// Nil when the value went away rather than changed.
    public let after: String?
    public var id: String { key }

    public init(key: String, label: String, before: String?, after: String?) {
      self.key = key
      self.label = label
      self.before = before
      self.after = after
    }
  }

  public let id: String
  public let kind: ArgusProtocol.AssistantChangeKind
  public let action: ArgusProtocol.AssistantChangeAction
  public let scope: String?
  /// The automation's or teammate's name.
  public let subject: String?
  public let undoable: Bool
  public let rows: [Row]
  /// A teammate's own change in one line ("Now following #checkout-feedback until 29 Dec"),
  /// shown compact instead of the card's rows.
  public let line: String?
  /// A follow's one-off look back, or a teammate's catch-up run.
  public let catchUp: CatchUp?

  public struct CatchUp: Equatable, Sendable {
    public let automationId: String
    public let followIds: [String]
    /// Nil until the run starts.
    public let runId: String?

    public init(automationId: String, followIds: [String], runId: String?) {
      self.automationId = automationId
      self.followIds = followIds
      self.runId = runId
    }

    init(_ wire: ArgusProtocol.AssistantChangeCatchUp) {
      self.init(automationId: wire.automationId, followIds: wire.followIds, runId: wire.runId)
    }
  }

  /// Where the line's Catch up stands: offered until its run starts, then a link to that run.
  public enum CatchUpState: Equatable, Sendable {
    case offered
    case started(ArgusRoute)
  }

  /// Nil without a catch-up or once the change is undone. `stored` is the host's
  /// copy of the change, newer than the transcript once Catch up was tapped.
  public func catchUpState(stored: ArgusProtocol.AssistantChange?) -> CatchUpState? {
    guard stored?.undone != true, let catchUp = stored?.catchUp.map(CatchUp.init) ?? catchUp else { return nil }
    guard let runId = catchUp.runId else { return .offered }
    return .started(.automation(id: catchUp.automationId, runId: runId))
  }

  /// Nil for anything but a finished, successful Argus tool call that reports a change.
  public init?(call: RemoteToolCall) {
    guard let text = ToolGroups.assistantChangeText(call) else { return nil }
    self.init(resultText: text)
  }

  init?(resultText: String) {
    struct Result: Decodable {
      let change_id: String
      let kind: ArgusProtocol.AssistantChangeKind?
      let action: ArgusProtocol.AssistantChangeAction?
      let scope: String?
      let subject: String?
      let undoable: Bool?
      let deltas: [ArgusProtocol.AssistantChangeDelta]
      let line: String?
      let catch_up: ArgusProtocol.AssistantChangeCatchUp?
    }
    guard let data = resultText.data(using: .utf8),
      let result = try? JSONDecoder().decode(Result.self, from: data)
    else { return nil }
    id = result.change_id
    kind = result.kind ?? .setting
    action = result.action ?? .update
    scope = result.scope
    subject = result.subject.flatMap { $0.isEmpty ? nil : $0 }
    undoable = result.undoable ?? true
    line = result.line.flatMap { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : $0 }
    catchUp = result.catch_up.map(CatchUp.init)
    // Automation and teammate values arrive display-ready ("argus", "Weekdays at 07:00").
    let isSetting = kind == .setting
    rows = result.deltas.map {
      Row(
        key: $0.key, label: Self.label($0.key),
        before: isSetting || $0.before != nil ? Self.value($0.before, verbatim: !isSetting) : nil,
        after: isSetting || $0.after != nil || $0.before == nil ? Self.value($0.after, verbatim: !isSetting) : nil)
    }
  }

  /// What happened, where the card's title goes.
  public var title: String {
    switch kind {
    case .automation:
      switch action {
      case .create: "Created automation"
      case .delete: "Deleted automation"
      case .enable: "Turned on automation"
      case .disable: "Paused automation"
      case .run: "Started a run"
      case .move: "Moved to a teammate"
      default: "Edited automation"
      }
    case .teammate:
      switch action {
      case .create: "Created teammate"
      case .delete: "Deleted teammate"
      case .enable: "Turned on teammate"
      case .disable: "Paused teammate"
      case .addJob: "Added a job"
      case .removeJob: "Removed a job"
      case .follow: "Followed"
      case .unfollow: "Stopped following"
      default: "Edited teammate"
      }
    case .blueprint:
      switch action {
      case .create: "Created blueprint"
      case .delete: "Deleted blueprint"
      case .run: "Started a project"
      default: "Edited blueprint"
      }
    case .widget:
      switch action {
      case .create: "Created widget"
      case .delete: "Deleted widget"
      case .approve: "Approved its command"
      default: "Edited widget"
      }
    default: scopeTitle
    }
  }

  /// Where a setting lives, as Settings names it.
  public var scopeTitle: String {
    switch scope {
    case "project": "Project Settings"
    case "user_project": "Your Project Preferences"
    case "mac": "Mac App"
    default: "Settings"
    }
  }

  private static let labels: [String: String] = [
    "ui_scale": "Display size",
    "llm": "Model",
    "default_llm": "Default model",
    "color_theme": "Colour theme",
    "browser_url": "Browser URL",
    "mcp_servers": "MCP servers",
  ]

  /// `editor_font_size` → "Editor font size".
  public static func label(_ key: String) -> String {
    if let known = labels[key] { return known }
    let words = key.replacingOccurrences(of: "_", with: " ")
    return words.prefix(1).uppercased() + words.dropFirst()
  }

  /// A value as a person reads it; never raw JSON.
  public static func value(_ value: JSONValue?, verbatim: Bool = false) -> String {
    if verbatim, case .string(let s) = value, !s.isEmpty { return s }
    return switch value {
    case nil, .null: "Default"
    case .bool(let on): on ? "On" : "Off"
    case .number(let n): n.rounded() == n ? String(Int(n)) : String(n)
    case .string(let s) where s.isEmpty: "Empty"
    case .string(let s) where s.range(of: "^[a-z][a-z_]*$", options: .regularExpression) != nil:
      label(s)
    case .string(let s): s
    case .array(let items): items.count == 1 ? "1 item" : "\(items.count) items"
    case .object: "Custom"
    }
  }
}
