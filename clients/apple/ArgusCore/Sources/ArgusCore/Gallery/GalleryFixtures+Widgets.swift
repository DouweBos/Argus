import ArgusKit
import Foundation

/// Custom widgets for both galleries: the host's nine templates as `widgets.templates`
/// serves them (fixture data, 2026-12-19), and a computer's widgets built from them in
/// every state a row shows: fresh, refreshing, failed and waiting for approval.
extension GalleryFixtures {
  public static let failedWidgetId = "w-my-prs"
  public static let pendingWidgetId = "w-on-call"
  public static let widgetCommandError = "Exited with code 1: gh: not logged in"

  private static var nowMs: Double { Date().timeIntervalSince1970 * 1000 }

  /// The templates' JSON, nulls dropped.
  static let widgetTemplatesJSON = #"""
[
{"id":"prs-to-review","title":"PRs to review","description":"Count and newest PRs waiting on your review","prompt":"A small widget listing my open PRs on argus that wait for my review, newest first","source_label":"GitHub","accent":"blue","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","sizes":["small","large"],"text":"argus","style":"caption"},{"type":"text","sizes":["medium"],"text":"argus · 4 PRs to review","style":"caption"},{"type":"metric","sizes":["small","large"],"value":"4","label":"PRs to review"},{"type":"list","sizes":["medium","large"],"rows":[{"title":"Custom widgets on the Home Screen","caption":"#812 · maya · 2h ago","link":"https://github.com/houwert/argus/pull/812"},{"title":"Faster worktree setup","caption":"#809 · sam · 5h ago","link":"https://github.com/houwert/argus/pull/809"},{"title":"Fix sign-in timeout on Android","caption":"#806 · lee · 20h ago","link":"https://github.com/houwert/argus/pull/806"},{"title":"Peacock: ring progress","caption":"#801 · ana · 30h ago","link":"https://github.com/houwert/argus/pull/801"}],"empty":"Nothing waiting on you"}]}},
{"id":"my-open-prs","title":"My open PRs","description":"Your PRs with their checks and review state","prompt":"A medium widget with my open PRs on argus, each with its checks and review state","source_label":"GitHub","accent":"indigo","sizes":["medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"My PRs · 3 open","style":"caption"},{"type":"list","rows":[{"title":"Custom widgets on the Home Screen","caption":"#812 · Review required","badge":"pending","tone":"warn","link":"https://github.com/houwert/argus/pull/812"},{"title":"Widget intro sheet","caption":"#810 · Approved","badge":"passing","tone":"ok","link":"https://github.com/houwert/argus/pull/810"},{"title":"Refresh scheduler","caption":"#807 · Changes requested","badge":"failing","tone":"fail","link":"https://github.com/houwert/argus/pull/807"}],"empty":"No open PRs"}]}},
{"id":"ci-main","title":"CI on main","description":"The last run of each workflow on main","prompt":"A small widget with the CI status on main for argus, per workflow","source_label":"GitHub","accent":"green","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"CI main","style":"caption"},{"type":"badge","text":"passing","tone":"ok"},{"type":"list","rows":[{"title":"CI","caption":"1h ago","badge":"success","tone":"ok","link":"https://github.com/houwert/argus/actions"},{"title":"Release","caption":"6h ago","badge":"success","tone":"ok","link":"https://github.com/houwert/argus/actions"},{"title":"Lint","caption":"1h ago","badge":"success","tone":"ok","link":"https://github.com/houwert/argus/actions"},{"title":"Nightly","caption":"14h ago","badge":"failure","tone":"fail","link":"https://github.com/houwert/argus/actions"}]}]}},
{"id":"release-countdown","title":"Release countdown","description":"Days to the next release, with its version","prompt":"A small countdown to our next release, v0.94 on Friday","source_label":"Static","accent":"orange","sizes":["small","medium"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"Release","style":"caption"},{"type":"text","text":"v0.94","style":"title"},{"type":"countdown","label":"ships in","date":1797940800000}]}},
{"id":"cycle-progress","title":"Cycle progress","description":"Linear cycle: done, left and issues at risk","prompt":"A medium widget with my team's current Linear cycle: done and left, and the issues at risk","source_label":"Linear","accent":"purple","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","sizes":["small","large"],"text":"Cycle 31","style":"caption"},{"type":"text","sizes":["medium"],"text":"Cycle 31 · 9 left","style":"caption"},{"type":"metric","sizes":["small","large"],"value":"9","label":"left"},{"type":"progress","shape":"bar","fraction":0.6086956521739131},{"type":"list","sizes":["medium","large"],"label":"2 at risk","rows":[{"title":"Fix sign-in timeout","caption":"ARG-412","badge":"Blocked","tone":"warn"},{"title":"Widget refresh on push","caption":"ARG-418","badge":"At risk","tone":"warn"}]}]}},
{"id":"crash-free","title":"Crash-free sessions","description":"Crash-free rate with a 7-day trend","prompt":"A small widget with our app's crash-free sessions rate from PostHog and a 7-day sparkline","source_label":"PostHog","accent":"teal","sizes":["small","medium"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"Crash-free","style":"caption"},{"type":"metric","value":"99.6%","delta":"+0.2%","tone":"ok"},{"type":"sparkline","points":[0.991,0.993,0.99,0.995,0.994,0.997,0.996]}]}},
{"id":"agent-spend","title":"Agent spend","description":"This week's usage across your accounts","prompt":"A small widget with this week's agent spend and a daily sparkline","source_label":"Argus","accent":"pink","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"Agent spend","style":"caption"},{"type":"metric","value":"$42","label":"this week"},{"type":"sparkline","points":[4.1,7.8,5.2,9.6,6.4,3.9,5.3]},{"type":"list","sizes":["large"],"rows":[{"title":"Claude Code","badge":"$37"},{"title":"Codex","badge":"$6"}]}]}},
{"id":"agents-at-work","title":"Agents at work","description":"Running and waiting agents per project","prompt":"A widget with my running and waiting agents per project","source_label":"Argus","accent":"graphite","sizes":["small","medium","large"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","sizes":["small","large"],"text":"Agents","style":"caption"},{"type":"text","sizes":["medium"],"text":"Agents · 5 running · 2 waiting","style":"caption"},{"type":"stack","sizes":["small","large"],"axis":"horizontal","spacing":12,"children":[{"type":"metric","value":"5","label":"running"},{"type":"metric","value":"2","label":"waiting","tone":"warn"}]},{"type":"list","sizes":["medium","large"],"rows":[{"title":"argus","caption":"3 running","badge":"1 waiting","tone":"warn"},{"title":"peacock","caption":"1 running","badge":"1 waiting","tone":"warn"},{"title":"houwert.dev","caption":"1 running","badge":"0 waiting","tone":"warn"}],"empty":"No agents at work"}]}},
{"id":"on-call","title":"On-call","description":"Who is on call, and until when","prompt":"A small widget showing who is on call for our team and until when, from our on-call script","source_label":"Script","accent":"red","sizes":["small","medium"],"view":{"type":"stack","axis":"vertical","children":[{"type":"text","text":"On call","style":"caption"},{"type":"text","text":"Maya Chen","style":"title","max_lines":1},{"type":"text","text":"until Dec 21","style":"caption"},{"type":"text","sizes":["medium"],"text":"Next: Sam Okafor","style":"body"}]}}
]
"""#

  static var widgetTemplateRecords: [[String: Any]] {
    (try? JSONSerialization.jsonObject(with: Data(widgetTemplatesJSON.utf8))) as? [[String: Any]] ?? []
  }

  /// The templates, decoded, for a story that draws them directly.
  public static var widgetTemplates: [ArgusProtocol.WidgetTemplate] {
    (try? JSONDecoder().decode([ArgusProtocol.WidgetTemplate].self, from: Data(widgetTemplatesJSON.utf8))) ?? []
  }

  private static func templateView(_ id: String) -> [String: Any] {
    widgetTemplateRecords.first { $0["id"] as? String == id }?["view"] as? [String: Any] ?? ["type": "stack"]
  }

  /// A template's view with its header caption and first metric swapped, for a second widget off one template.
  private static func view(_ template: String, caption: String? = nil, value: String? = nil) -> [String: Any] {
    var view = templateView(template)
    var children = view["children"] as? [[String: Any]] ?? []
    if let caption, let index = children.firstIndex(where: { $0["style"] as? String == "caption" }) {
      children[index]["text"] = caption
    }
    if let value, let index = children.firstIndex(where: { $0["type"] as? String == "metric" }) {
      children[index]["value"] = value
    }
    view["children"] = children
    return view
  }

  private static func gh(_ args: String, approved: Bool = true, repo: String = "Argus") -> [String: Any] {
    ["kind": "command", "command": "gh \(args)", "repo_root": "/Users/dev/Projects/\(repo)", "approved": approved]
  }

  private static func widget(
    _ id: String, _ title: String, accent: String, sizes: [String] = ["small", "medium", "large"],
    template: String?, view: [String: Any]?, source: [String: Any], label: String, status: String = "ok",
    error: String? = nil, refreshedMinutesAgo: Double? = 5, createdDaysAgo: Double, link: String? = nil
  ) -> [String: Any] {
    [
      "id": id, "title": title, "accent": accent, "sizes": sizes, "layout": ["type": "stack"],
      "link": link as Any? ?? NSNull(), "resolved_link": link as Any? ?? NSNull(), "source": source,
      "refresh_minutes": 15, "prompt": NSNull(), "template_id": template as Any? ?? NSNull(),
      "source_label": label, "status": status, "error": error as Any? ?? NSNull(),
      "refreshed_at": refreshedMinutesAgo.map { nowMs - $0 * 60_000 } as Any? ?? NSNull(),
      "view": view as Any? ?? NSNull(),
      "created_at": nowMs - createdDaysAgo * 86_400_000, "updated_at": nowMs - createdDaysAgo * 86_400_000,
    ]
  }

  static var customWidgetRecords: [[String: Any]] {
    [
      widget(
        "w-prs", "PRs to review", accent: "blue", template: "prs-to-review", view: view("prs-to-review"),
        source: gh("pr list --search review-requested:@me --json number,title,author,createdAt,url"),
        label: "GitHub", refreshedMinutesAgo: 5, createdDaysAgo: 1,
        link: "https://github.com/houwert/argus/pulls/review-requested/@me"),
      widget(
        "w-ci", "CI on main", accent: "green", template: "ci-main", view: view("ci-main"),
        source: gh("run list --branch main --json workflowName,conclusion,createdAt"), label: "GitHub",
        refreshedMinutesAgo: 12, createdDaysAgo: 2, link: "https://github.com/houwert/argus/actions"),
      widget(
        failedWidgetId, "My open PRs", accent: "indigo", sizes: ["medium", "large"], template: "my-open-prs",
        view: view("my-open-prs"), source: gh("pr list --author @me --json number,title,reviewDecision"),
        label: "GitHub", status: "failed", error: widgetCommandError, refreshedMinutesAgo: 125, createdDaysAgo: 3),
      widget(
        "w-release", "Release countdown", accent: "orange", sizes: ["small", "medium"],
        template: "release-countdown", view: view("release-countdown"),
        source: ["kind": "none", "data": ["version": "v0.94", "date": "2026-12-22"]], label: "Static",
        refreshedMinutesAgo: 40, createdDaysAgo: 4),
      widget(
        "w-cycle", "Cycle progress", accent: "purple", template: "cycle-progress", view: view("cycle-progress"),
        source: ["kind": "mcp", "server": "linear", "tool": "list_issues", "arguments": [:], "repo_root": NSNull()],
        label: "Linear", status: "refreshing", refreshedMinutesAgo: 15, createdDaysAgo: 5),
      widget(
        "w-crash", "Crash-free sessions", accent: "teal", sizes: ["small", "medium"], template: "crash-free",
        view: view("crash-free"),
        source: ["kind": "mcp", "server": "posthog", "tool": "query", "arguments": [:], "repo_root": NSNull()],
        label: "PostHog", refreshedMinutesAgo: 9, createdDaysAgo: 6),
      widget(
        "w-spend", "Agent spend", accent: "pink", template: "agent-spend", view: view("agent-spend"),
        source: ["kind": "argus", "dataset": "usage"], label: "Argus", refreshedMinutesAgo: 2, createdDaysAgo: 7),
      widget(
        "w-agents", "Agents at work", accent: "graphite", template: "agents-at-work", view: view("agents-at-work"),
        source: ["kind": "argus", "dataset": "agents"], label: "Argus", refreshedMinutesAgo: 1, createdDaysAgo: 8),
      widget(
        pendingWidgetId, "On-call", accent: "red", sizes: ["small", "medium"], template: "on-call", view: nil,
        source: ["kind": "command", "command": "./scripts/oncall.sh --json", "repo_root": "/Users/dev/Projects/Argus",
          "approved": false],
        label: "Script", status: "needs_approval", refreshedMinutesAgo: nil, createdDaysAgo: 0.01),
      widget(
        "w-peacock-prs", "Peacock reviews", accent: "teal", template: "prs-to-review",
        view: view("prs-to-review", caption: "peacock", value: "2"),
        source: gh("pr list --search review-requested:@me --json number,title,author,createdAt,url", repo: "peacock"),
        label: "GitHub", refreshedMinutesAgo: 7, createdDaysAgo: 10),
      widget(
        "w-android-ci", "Android nightly", accent: "yellow", template: "ci-main",
        view: view("ci-main", caption: "Android nightly"),
        source: gh("run list --workflow nightly.yml --json conclusion,createdAt", repo: "Argus"), label: "GitHub",
        refreshedMinutesAgo: 22, createdDaysAgo: 12),
    ]
  }

  /// The decoded widgets, for stories that draw rows directly.
  public static var customWidgets: [ArgusProtocol.CustomWidget] {
    let data = (try? JSONSerialization.data(withJSONObject: customWidgetRecords)) ?? Data()
    return (try? JSONDecoder().decode([ArgusProtocol.CustomWidget].self, from: data)) ?? []
  }

  /// A computer with a dozen widgets, and the templates.
  public static var widgets: [String: String] {
    [
      "widgets.list": GalleryJSON.encode(["widgets": customWidgetRecords]),
      "widgets.templates": GalleryJSON.encode(["templates": widgetTemplateRecords]),
    ]
  }

  public static var noWidgets: [String: String] {
    [
      "widgets.list": GalleryJSON.encode(["widgets": []]),
      "widgets.templates": GalleryJSON.encode(["templates": widgetTemplateRecords]),
    ]
  }

  // MARK: Change cards

  public static let widgetChangeId = "ch-widget"
  public static let pendingWidgetChangeId = "ch-widget-pending"

  private static func widgetChange(_ id: String, _ action: String, _ record: [String: Any], deltas: [[String: Any]])
    -> [String: Any]
  {
    let source = record["source"] as? [String: Any]
    let pending = source?["approved"] as? Bool == false ? source?["command"] : nil
    return [
      "id": id, "kind": "widget", "action": action, "scope": NSNull(), "repo_root": NSNull(),
      "subject": record["title"] ?? "", "deltas": deltas, "undoable": true, "undone": false, "at": 0,
      "widget": [
        "widget_id": record["id"] ?? "", "title": record["title"] ?? "", "accent": record["accent"] ?? "blue",
        "sizes": record["sizes"] ?? [], "view": record["view"] ?? NSNull(), "status": record["status"] ?? "ok",
        "pending_command": pending ?? NSNull(),
      ],
    ]
  }

  private static var widgetChangeRecords: [[String: Any]] {
    let records = customWidgetRecords
    let prs = records[0]
    let pending = records.first { $0["id"] as? String == pendingWidgetId } ?? prs
    return [
      widgetChange(
        widgetChangeId, "create", prs,
        deltas: [
          ["key": "source", "after": "gh pr list --search review-requested:@me (in Argus)"],
          ["key": "refresh", "after": "Every 15 min"], ["key": "sizes", "after": "Small, Medium, Large"],
        ]),
      widgetChange(
        pendingWidgetChangeId, "create", pending,
        deltas: [
          ["key": "source", "after": "./scripts/oncall.sh --json (in Argus)"],
          ["key": "refresh", "after": "Every 15 min"], ["key": "sizes", "after": "Small, Medium"],
        ]),
    ]
  }

  /// The widgets plus the Assistant's change list, for the change card stories.
  public static var widgetChanges: [String: String] {
    widgets.merging(["assistant.changes": GalleryJSON.encode(["changes": widgetChangeRecords])]) { a, _ in a }
  }

  /// A change card as the transcript reads it from the tool's result.
  public static func widgetChangeSummary(_ id: String) -> AssistantChangeSummary? {
    guard let record = widgetChangeRecords.first(where: { $0["id"] as? String == id }) else { return nil }
    return AssistantChangeSummary(
      resultText: GalleryJSON.encode([
        "change_id": id, "kind": "widget", "action": record["action"] ?? "create", "subject": record["subject"] ?? "",
        "scope": NSNull(), "repo_root": NSNull(), "deltas": record["deltas"] ?? [], "undoable": true,
      ]))
  }
}
