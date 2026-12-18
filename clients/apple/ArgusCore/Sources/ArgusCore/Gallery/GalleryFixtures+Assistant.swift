import ArgusKit
import Foundation

/// The Argus assistant's chat for the Mac and iOS stories: two settings changes
/// (the second undone), a screen it opened, then automation and teammate changes:
/// one paused, one moved to a teammate, one created, a deletion that was undone
/// and a run started; then a blueprint's instructions revised. Its agent is `transcriptAgent`.
extension GalleryFixtures {
  /// Why the chat couldn't open, as the host says it.
  public static let assistantOpenFailure = "Claude Code isn't signed in on this computer, so the assistant can't start."

  public static var assistantChatFixtures: [String: String] {
    var fixtures = transcript(.assistant)
    fixtures["assistant.open"] = GalleryJSON.encode([
      "agent_id": transcriptAgent, "session_id": transcriptSession,
    ])
    fixtures["assistant.changes"] = GalleryJSON.encode(["changes": [
      change("ch1", "app", [("theme", "dark", "light")], undone: false),
      change("ch2", "mac", [("editor_font_size", 13, 14), ("editor_wrap_lines", false, true)], undone: true),
      change("ch3", .automation("disable", "Nightly triage"), [("enabled", true, false)], undone: false),
      change(
        "ch4", .automation("move", "Dependency bumps"), [("teammate", "None", "Release captain")], undone: false),
      change("ch5", .automation("create", "Weekly changelog"), Self.createdRows, undone: false),
      change("ch6", .automation("delete", "Stale branch sweep"), Self.deletedRows, undone: true),
      change(
        "ch7", .automation("run", "Nightly triage"), [], undone: false, undoable: false),
      change("ch8", .teammate("add_job", "Release captain"), Self.jobRows, undone: false),
      change("ch9", .blueprint("update", "Mac app"), Self.revisedRows, undone: false),
    ]])
    return fixtures
  }

  /// What a change touched: settings in a scope, or a named automation or teammate.
  enum ChangeTarget {
    case setting(String)
    case automation(String, String)
    case teammate(String, String)
    case blueprint(String, String)

    var fields: [String: Any] {
      switch self {
      case .setting(let scope):
        ["kind": "setting", "action": "update", "scope": scope, "subject": NSNull()]
      case .automation(let action, let subject):
        ["kind": "automation", "action": action, "scope": NSNull(), "subject": subject]
      case .teammate(let action, let subject):
        ["kind": "teammate", "action": action, "scope": NSNull(), "subject": subject]
      case .blueprint(let action, let subject):
        ["kind": "blueprint", "action": action, "scope": NSNull(), "subject": subject]
      }
    }
  }

  /// A delta with no `before` is a value the change brought in; no `after`, one it took away.
  typealias Delta = (key: String, before: Any?, after: Any?)

  private static var createdRows: [Delta] {
    [("schedule", nil, "Fridays at 16:00"), ("runner", nil, "Claude Code"), ("projects", nil, "argus, peacock")]
  }
  private static var deletedRows: [Delta] { [("schedule", "Weekdays at 07:00", nil), ("projects", "argus", nil)] }
  private static var revisedRows: [Delta] { [("instructions", nil, "Rewritten")] }
  private static var jobRows: [Delta] { [("job", nil, "Weekly summary"), ("schedule", nil, "Mondays at 09:00")] }

  private static func deltas(_ deltas: [Delta]) -> [[String: Any]] {
    deltas.map { delta in
      var raw: [String: Any] = ["key": delta.key]
      if let before = delta.before { raw["before"] = before }
      if let after = delta.after { raw["after"] = after }
      return raw
    }
  }

  private static func change(
    _ id: String, _ scope: String, _ deltas: [Delta], undone: Bool
  ) -> [String: Any] {
    change(id, .setting(scope), deltas, undone: undone)
  }

  private static func change(
    _ id: String, _ target: ChangeTarget, _ deltas: [Delta], undone: Bool, undoable: Bool = true
  ) -> [String: Any] {
    target.fields.merging([
      "id": id, "repo_root": NSNull(), "undone": undone, "undoable": undoable, "at": 0,
      "deltas": Self.deltas(deltas),
    ]) { a, _ in a }
  }

  /// A settings result in the shape older hosts send: no kind, action or subject.
  private static func changeResult(_ id: String, _ scope: String, _ deltas: [Delta]) -> String {
    GalleryJSON.encode([
      "change_id": id, "scope": scope, "repo_root": NSNull(), "deltas": Self.deltas(deltas),
    ])
  }

  private static func changeResult(
    _ id: String, _ target: ChangeTarget, _ deltas: [Delta], undoable: Bool = true
  ) -> String {
    GalleryJSON.encode(
      target.fields.merging([
        "change_id": id, "repo_root": NSNull(), "undoable": undoable, "deltas": Self.deltas(deltas),
      ]) { a, _ in a })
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
      user("u4", 9, "Pause nightly triage and hand dependency bumps to the release captain"),
      assistant(
        "m4", 10,
        calls: [
          call(
            "c4", "mcp__argus__set_automation_enabled", ["automation": "Nightly triage", "enabled": false],
            output: changeResult("ch3", .automation("disable", "Nightly triage"), [("enabled", true, false)])),
          call(
            "c5", "mcp__argus__move_automation_to_teammate",
            ["automation": "Dependency bumps", "teammate": "Release captain", "confirm": true],
            output: changeResult(
              "ch4", .automation("move", "Dependency bumps"), [("teammate", "None", "Release captain")])),
        ]),
      assistant("m4b", 10, text: ["[Nightly triage](argus://automations/auto-triage) is paused and [Release captain](argus://teammates/tm-release) now runs dependency bumps."]),
      user("u5", 12, "Write a changelog every Friday afternoon, and drop the stale branch sweep"),
      assistant(
        "m5", 13,
        calls: [
          call(
            "c6", "mcp__argus__create_automation",
            ["name": "Weekly changelog", "cron": "0 16 * * 5", "projects": ["argus", "peacock"]],
            output: changeResult("ch5", .automation("create", "Weekly changelog"), createdRows)),
          call(
            "c7", "mcp__argus__delete_automation", ["automation": "Stale branch sweep"],
            output: "Deleting Stale branch sweep removes its schedule and run history. Ask the user to confirm, then call again with confirm: true."),
          call(
            "c8", "mcp__argus__delete_automation", ["automation": "Stale branch sweep", "confirm": true],
            output: changeResult("ch6", .automation("delete", "Stale branch sweep"), deletedRows)),
        ]),
      assistant("m5b", 13, text: ["[Weekly changelog](argus://automations/auto-changelog) runs Fridays at 16:00. Stale branch sweep is gone; Undo brings it back."]),
      user("u6", 15, "Have the release captain post a summary every Monday, and run nightly triage once now anyway"),
      assistant(
        "m6", 16,
        calls: [
          call(
            "c10", "mcp__argus__add_teammate_job",
            ["teammate": "Release captain", "name": "Weekly summary", "cron": "0 9 * * 1"],
            output: changeResult("ch8", .teammate("add_job", "Release captain"), jobRows)),
          call(
            "c9", "mcp__argus__run_automation", ["automation": "Nightly triage"],
            output: changeResult("ch7", .automation("run", "Nightly triage"), [], undoable: false)),
        ]),
      assistant("m6b", 16, text: ["[Release captain](argus://teammates/tm-release) posts a summary Mondays at 09:00, and [Nightly triage](argus://automations/auto-triage/runs/run-42) is running now. Change who it pings in [Notifications](argus://settings/notifications)."]),
      user("u7", 18, "Is my Mac app blueprint still up to date?"),
      assistant(
        "m7", 19,
        calls: [
          call(
            "c11", "mcp__argus__get_blueprint", ["blueprint_id": "bp-mac"],
            output: "Mac app: 1 reference, 34 commits since the blueprint last changed."),
          call(
            "c12", "mcp__argus__revise_blueprint",
            ["blueprint_id": "bp-mac", "note": "The reference moved to Swift 6 and notarizes with notarytool"],
            output: changeResult("ch9", .blueprint("update", "Mac app"), revisedRows)),
        ]),
      assistant("m7b", 19, text: ["[Mac app](argus://blueprints/bp-mac) had fallen behind its reference: it now sets up Swift 6 and notarizes with notarytool."]),
    ]
  }
}
