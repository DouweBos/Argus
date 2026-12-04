import ArgusKit
import Foundation

/// What an assistant `update_settings` call changed, read from its tool result,
/// in the words its card shows: "Theme: Dark → Light".
public struct SettingsChange: Equatable, Sendable {
  public struct Row: Equatable, Sendable, Identifiable {
    public let key: String
    public let label: String
    public let before: String
    public let after: String
    public var id: String { key }
  }

  public let id: String
  public let scope: String
  public let rows: [Row]

  public static let toolName = "mcp__argus__update_settings"

  /// Nil for anything but a finished, successful `update_settings`.
  public init?(call: RemoteToolCall) {
    guard call.name == Self.toolName, call.isError != true else { return nil }
    let text = call.resultBlocks.compactMap { block -> String? in
      if case .text(let text) = block { return text }
      return nil
    }.joined()
    self.init(resultText: text)
  }

  init?(resultText: String) {
    struct Result: Decodable {
      let change_id: String
      let scope: String
      let deltas: [ArgusProtocol.AssistantSettingDelta]
    }
    guard let data = resultText.data(using: .utf8),
      let result = try? JSONDecoder().decode(Result.self, from: data)
    else { return nil }
    id = result.change_id
    scope = result.scope
    rows = result.deltas.map {
      Row(key: $0.key, label: Self.label($0.key), before: Self.value($0.before), after: Self.value($0.after))
    }
  }

  /// Where it lives, as Settings names it.
  public var scopeTitle: String {
    switch scope {
    case "app": "Settings"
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
  public static func value(_ value: JSONValue?) -> String {
    switch value {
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
