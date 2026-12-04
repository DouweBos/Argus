import ArgusKit
import Foundation

/// The Argus assistant's chat for the Mac and iOS stories: two settings changes,
/// the second undone, then a screen it opened. Its agent is `transcriptAgent`.
extension GalleryFixtures {
  public static var assistantChatFixtures: [String: String] {
    var fixtures = transcript(.assistant)
    fixtures["assistant.open"] = GalleryJSON.encode([
      "agent_id": transcriptAgent, "session_id": transcriptSession,
    ])
    fixtures["assistant.changes"] = GalleryJSON.encode(["changes": [
      change("ch1", "app", [("theme", "dark", "light")], undone: false),
      change("ch2", "mac", [("editor_font_size", 13, 14), ("editor_wrap_lines", false, true)], undone: true),
    ]])
    return fixtures
  }

  private static func change(
    _ id: String, _ scope: String, _ deltas: [(String, Any, Any)], undone: Bool
  ) -> [String: Any] {
    [
      "id": id, "scope": scope, "repo_root": NSNull(), "undone": undone, "at": 0,
      "deltas": deltas.map { ["key": $0.0, "before": $0.1, "after": $0.2] },
    ]
  }

  private static func changeResult(_ id: String, _ scope: String, _ deltas: [(String, Any, Any)]) -> String {
    GalleryJSON.encode([
      "change_id": id, "scope": scope, "repo_root": NSNull(),
      "deltas": deltas.map { ["key": $0.0, "before": $0.1, "after": $0.2] },
    ])
  }

  static var assistantChat: [[String: Any]] {
    [
      user("u1", 0, "Switch to the light theme"),
      assistant(
        "m1", 1,
        calls: [
          call(
            "c1", "mcp__argus__update_settings", ["scope": "app", "patch": ["theme": "light"]],
            output: changeResult("ch1", "app", [("theme", "dark", "light")]))
        ]),
      assistant("m1b", 1, text: ["Switched to the light theme."]),
      user("u2", 3, "Make the code font 14 and wrap long lines"),
      assistant(
        "m2", 4,
        calls: [
          call(
            "c2", "mcp__argus__update_settings",
            ["scope": "mac", "patch": ["editor_font_size": 14, "editor_wrap_lines": true]],
            output: changeResult("ch2", "mac", [("editor_font_size", 13, 14), ("editor_wrap_lines", false, true)]))
        ]),
      assistant("m2b", 4, text: ["Editor font is 14 and long lines wrap."]),
      user("u3", 6, "Where do I change keyboard shortcuts?"),
      assistant(
        "m3", 7,
        calls: [call("c3", "mcp__argus__navigate", ["route": "/settings/keyboard"], output: "Showing /settings/keyboard.")]),
      assistant(
        "m3b", 7,
        text: ["It's in **Settings → Keyboard**, which I opened for you. Click a command's key and press the new one."]),
    ]
  }
}
