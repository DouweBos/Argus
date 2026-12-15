import ArgusKit
import Foundation

/// The Overview header's one sentence of what an automation does, built from
/// its settings. The trigger, projects, sources and autonomy link to their page.
public struct AutomationSentence: Hashable, Sendable {
  public struct Part: Hashable, Sendable {
    public let text: String
    /// The settings page this part opens; nil for the words between them.
    public let page: AutomationSection?
  }

  public enum Tense: Sendable {
    /// "At 9:00 on weekdays, in Argus, reads GitHub issues and proposes what's worth doing."
    case present
    /// "Its first run will read GitHub issues in Argus and propose what's worth doing."
    case firstRun
  }

  public let parts: [Part]
  public var text: String { parts.map(\.text).joined() }

  public init(parts: [Part]) { self.parts = parts }

  public init(
    _ detail: RemoteAutomationDetail, tense: Tense = .present,
    projectName: (String) -> String = { URL(fileURLWithPath: $0).lastPathComponent },
    sourceLabel: (String) -> String = { $0 }
  ) {
    let projects = Self.projects(detail.repoRoots.map(projectName))
    let sources = detail.sourceIds.map(sourceLabel)
    let autonomy = Self.autonomy(detail.autonomy, base: tense == .firstRun)
    let reads = Self.reads(sources, base: tense == .firstRun)
    switch tense {
    case .present:
      parts = [
        Part(text: Self.trigger(detail), page: .schedule), Part(text: ", ", page: nil),
        Part(text: projects, page: .scope), Part(text: ", ", page: nil),
        Part(text: reads, page: .scope), Part(text: " and ", page: nil),
        Part(text: autonomy, page: .behaviour), Part(text: ".", page: nil),
      ]
    case .firstRun:
      parts = [
        Part(text: "Its first run will ", page: nil), Part(text: reads, page: .scope), Part(text: " ", page: nil),
        Part(text: projects, page: .scope), Part(text: " and ", page: nil),
        Part(text: autonomy, page: .behaviour), Part(text: ".", page: nil),
      ]
    }
  }

  /// "At 9:00 on weekdays", "When an issue is assigned to you", "When you run it".
  public static func trigger(_ detail: RemoteAutomationDetail) -> String {
    switch detail.triggerKind {
    case .schedule: return detail.cron.map { cronPhrase($0, timezone: detail.timezone) } ?? "On a schedule"
    case .once:
      guard let date = detail.runAt.flatMap({ OnceTime.date($0, timezone: detail.timezone) }) else { return "Once" }
      return "Once, on \(date.formatted(date: .abbreviated, time: .shortened))"
    case .manual: return "When you run it"
    case .webhook: return "When its webhook is called"
    case .slack: return detail.slackChannel.map { "When a message arrives in #\($0.name)" } ?? "When a Slack message arrives"
    case .signal:
      let on = events(detail.signal?.on ?? [])
      guard detail.signal?.fire == .daily, let at = detail.signal?.dailyAt else { return "When " + on }
      return "At \(at.hasPrefix("0") && at.count == 5 ? String(at.dropFirst()) : at) every day, after " + on
    }
  }

  /// "or wait for an issue assigned to you" under the first-run card; nil for a manual trigger.
  public static func waitFor(_ detail: RemoteAutomationDetail) -> String? {
    switch detail.triggerKind {
    case .manual: nil
    case .schedule, .once: "or wait for its first scheduled run"
    default:
      // A daily signal run reads "At 9:00 every day, after …": it waits for that time.
      trigger(detail).hasPrefix("When ")
        ? "or wait until " + lowercasedFirst(String(trigger(detail).dropFirst("When ".count)))
        : "or wait for its first scheduled run"
    }
  }

  /// "Runs when an issue is assigned to you": the status line of an automation with no next time.
  public static func runsWhen(_ detail: RemoteAutomationDetail) -> String {
    detail.triggerKind == .manual ? "Runs only when you press Run Now" : "Runs " + lowercasedFirst(trigger(detail))
  }

  static func events(_ on: [RemoteSignalEvent]) -> String {
    switch on.count {
    case 0: "an event arrives"
    case 1: event(on[0])
    case 2: "\(event(on[0])) or \(event(on[1]))"
    default: "any of \(on.count) events happens"
    }
  }

  static func event(_ event: RemoteSignalEvent) -> String {
    switch event {
    case .newIssue: "a new issue is opened"
    case .newPr: "a pull request is opened"
    case .assigned: "an issue is assigned to you"
    case .reviewRequested: "your review is requested"
    case .ciFailed: "your CI fails"
    case .mentioned: "you're mentioned"
    case .threadReply: "a followed thread gets a reply"
    case .channelMessage: "a followed channel gets a message"
    case .featureMentioned: "a followed feature is mentioned"
    case .prComment: "a followed pull request gets a comment"
    case .projectIssue: "an issue is opened in a followed project"
    case .issueComment: "a followed issue gets a comment"
    default: "a \(event.label.lowercased()) event arrives"
    }
  }

  /// `Labels.cronLabel` read as the start of a sentence: "09:00 weekdays" → "At 9:00 on weekdays".
  static func cronPhrase(_ cron: String, timezone: String?) -> String {
    let label = Labels.cronLabel(cron, timezone: timezone)
    guard label != cron else { return "On the schedule \(cron)" }
    let pieces = label.split(separator: " ", maxSplits: 1).map(String.init)
    guard pieces.count == 2, pieces[0].count == 5, pieces[0].dropFirst(2).first == ":" else {
      return label.prefix(1).uppercased() + label.dropFirst()
    }
    let time = pieces[0].hasPrefix("0") ? String(pieces[0].dropFirst()) : pieces[0]
    let rest = pieces[1]
    if rest == "daily" { return "At \(time) every day" }
    if rest.hasPrefix("monthly on the ") { return "At \(time) on the \(rest.dropFirst("monthly on the ".count)) of each month" }
    return "At \(time) on \(rest)"
  }

  static func projects(_ names: [String]) -> String {
    guard !names.isEmpty else { return "with no project" }
    return "in " + list(names)
  }

  static func reads(_ sources: [String], base: Bool) -> String {
    sources.isEmpty ? (base ? "follow its playbook" : "follows its playbook") : (base ? "read " : "reads ") + list(sources)
  }

  static func autonomy(_ rung: RemoteAutonomy?, base: Bool) -> String {
    switch rung {
    case .propose: base ? "propose what's worth doing" : "proposes what's worth doing"
    case .draft: base ? "draft the changes on a branch" : "drafts the changes on a branch"
    case .pr: base ? "open draft pull requests" : "opens draft pull requests"
    case .autoMerge: base ? "merge its pull requests once CI is green" : "merges its pull requests once CI is green"
    case nil: base ? "act at your default autonomy" : "acts at your default autonomy"
    }
  }

  /// "A", "A and B", "A, B and C", "A, B and 3 more".
  static func list(_ names: [String]) -> String {
    switch names.count {
    case 1: return names[0]
    case 2, 3: return names.dropLast().joined(separator: ", ") + " and " + names[names.count - 1]
    default: return names.prefix(2).joined(separator: ", ") + " and \(names.count - 2) more"
    }
  }

  static func lowercasedFirst(_ text: String) -> String { text.prefix(1).lowercased() + text.dropFirst() }
}
