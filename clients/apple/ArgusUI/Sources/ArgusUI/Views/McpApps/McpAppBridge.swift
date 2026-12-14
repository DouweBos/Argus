import ArgusCore
import Foundation

/// The host half of the MCP Apps protocol for one display-only view: the page it
/// runs in, and the answers to what it posts. Calls back into tools are refused.
public struct McpAppBridge: Sendable {
  public enum Output: Equatable, Sendable {
    /// A JSON-RPC message for the view.
    case send(String)
    case resize(Double)
  }

  public static let fallbackProtocolVersion = "2026-01-26"
  public static let refusal = "Argus shows this app read-only"

  public struct Context: Sendable {
    public var dark: Bool
    public var platform: String
    public var hostVersion: String

    public init(dark: Bool, platform: String, hostVersion: String) {
      self.dark = dark
      self.platform = platform
      self.hostVersion = hostVersion
    }
  }

  public private(set) var initialized = false
  private var sentInput = false
  private var sentResult = false

  public init() {}

  /// Answers one message the view posted.
  public mutating func receive(_ raw: String, call: RemoteToolCall, context: Context) -> [Output] {
    guard let data = raw.data(using: .utf8),
      let message = try? JSONDecoder().decode(JSONValue.self, from: data).objectValue,
      let method = message["method"]?.stringValue
    else { return [] }
    if let id = message["id"], id != .null {
      return [.send(Self.response(id: id, method: method, params: message["params"], context: context))]
    }
    switch method {
    case "ui/notifications/initialized":
      initialized = true
      return update(call: call)
    case "ui/notifications/size-changed":
      guard let height = message["params"]?.objectValue?["height"]?.numberValue else { return [] }
      return [.resize(height)]
    default:
      return []
    }
  }

  /// What the view hasn't been told yet: the call's input, then its result once it has one.
  public mutating func update(call: RemoteToolCall) -> [Output] {
    guard initialized else { return [] }
    var out: [Output] = []
    if !sentInput {
      sentInput = true
      out.append(.send(Self.notification("ui/notifications/tool-input", ["arguments": .object(call.input)])))
    }
    if !sentResult, call.status == .done || call.status == .error {
      sentResult = true
      out.append(.send(Self.notification("ui/notifications/tool-result", Self.toolResult(call))))
    }
    return out
  }

  // MARK: Messages

  static func response(id: JSONValue, method: String, params: JSONValue?, context: Context) -> String {
    switch method {
    case "ui/initialize":
      let version = params?.objectValue?["protocolVersion"]?.stringValue ?? fallbackProtocolVersion
      return encode([
        "jsonrpc": .string("2.0"), "id": id,
        "result": .object([
          "protocolVersion": .string(version),
          "hostInfo": .object(["name": .string("Argus"), "version": .string(context.hostVersion)]),
          "hostCapabilities": .object([:]),
          "hostContext": .object([
            "theme": .string(context.dark ? "dark" : "light"),
            "displayMode": .string("inline"),
            "availableDisplayModes": .array([.string("inline")]),
            "platform": .string(context.platform),
          ]),
        ]),
      ])
    case "ping":
      return encode(["jsonrpc": .string("2.0"), "id": id, "result": .object([:])])
    default:
      return encode([
        "jsonrpc": .string("2.0"), "id": id,
        "error": .object(["code": .number(-32601), "message": .string(refusal)]),
      ])
    }
  }

  static func notification(_ method: String, _ params: [String: JSONValue]) -> String {
    encode(["jsonrpc": .string("2.0"), "method": .string(method), "params": .object(params)])
  }

  /// The call's result as a `CallToolResult`; a lone JSON object also goes in as `structuredContent`.
  static func toolResult(_ call: RemoteToolCall) -> [String: JSONValue] {
    let texts: [String] = call.resultBlocks.compactMap {
      if case .text(let text) = $0 { return text }
      return nil
    }
    var result: [String: JSONValue] = [
      "content": .array(texts.map { .object(["type": .string("text"), "text": .string($0)]) })
    ]
    if texts.count == 1, let data = texts[0].data(using: .utf8),
      let object = try? JSONDecoder().decode(JSONValue.self, from: data), object.objectValue != nil
    {
      result["structuredContent"] = object
    }
    if call.isError == true || call.status == .error { result["isError"] = .bool(true) }
    return result
  }

  static func encode(_ object: [String: JSONValue]) -> String {
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    guard let data = try? encoder.encode(JSONValue.object(object)) else { return "{}" }
    return String(decoding: data, as: UTF8.self)
  }
}
