import ArgusCore
import ArgusKit
import SwiftUI

/// Opens a run, a job or a check from a chat card: the app routes it into a session's Actions view or
/// the browser. Unset, a card opens GitHub.
public struct OpenCiRunAction {
  let handler: @MainActor (CiRunTarget) -> Void

  public init(_ handler: @escaping @MainActor (CiRunTarget) -> Void) {
    self.handler = handler
  }

  @MainActor public func callAsFunction(_ target: CiRunTarget) { handler(target) }
}

extension EnvironmentValues {
  @Entry public var openCiRun: OpenCiRunAction?
  /// The session a transcript belongs to: a run card opens there when the run is in its repository.
  @Entry public var transcriptSessionId: String?
  /// Where an Actions card was shown from, which the host counts.
  @Entry var ciCardSource: ArgusProtocol.CiCardSource = .message
}

/// Reads while the card is on screen and the app is in front: off screen or backgrounded, it stops,
/// and it reads at once when it's back.
private struct CiCardVisibility: ViewModifier {
  @Environment(\.scenePhase) private var scenePhase
  @State private var visible = false
  let follow: @MainActor () async -> Void

  func body(content: Content) -> some View {
    content
      .onAppear { visible = true }
      .onDisappear { visible = false }
      .task(id: visible && inFront) {
        guard visible, inFront else { return }
        await follow()
      }
  }

  /// A backgrounded phone stops reading. On the Mac a closed window takes its cards off screen; a window
  /// outside any scene (the gallery's) reports `.background`, so the phase isn't asked there.
  private var inFront: Bool {
    #if os(iOS)
      scenePhase != .background
    #else
      true
    #endif
  }
}

extension View {
  fileprivate func followingWhileVisible(_ follow: @escaping @MainActor () async -> Void) -> some View {
    modifier(CiCardVisibility(follow: follow))
  }
}

/// Ticks every second while something on the card is running and reads are landing; else draws once.
private struct CiTicking<Content: View>: View {
  let ticking: Bool
  @ViewBuilder let content: (Date) -> Content

  var body: some View {
    if ticking {
      TimelineView(.periodic(from: .now, by: 1)) { context in content(context.date) }
    } else {
      content(Date())
    }
  }
}

/// The live card for one Actions run, under a message that links it or a tool call that watches it.
public struct CiRunLiveCard: View {
  @Environment(HostStore.self) private var host
  @Environment(\.transcriptSessionId) private var transcriptSessionId
  @Environment(\.ciCardSource) private var source
  let repo: String?
  let sessionId: String?
  let runId: Int
  let label: String
  @State private var feed: CiCardFeed<ArgusProtocol.CiRunCard>

  public init(repo: String?, sessionId: String?, runId: Int, label: String = "") {
    self.repo = repo
    self.sessionId = sessionId
    self.runId = runId
    self.label = label
    _feed = State(initialValue: CiCardFeed(key: HostStore.ciRunCardKey(runId: runId)))
  }

  public var body: some View {
    content
      .followingWhileVisible { [host, repo, runId, sessionId, transcriptSessionId, source] in
        await feed.follow(
          read: { try await host.ciRunCard(repo: repo, runId: runId, sessionId: sessionId ?? transcriptSessionId, source: source) },
          isActive: CiCards.isActive, isThrottled: { $0.unavailable == .rateLimited })
      }
  }

  @ViewBuilder
  private var content: some View {
    if let card = feed.card {
      CiRunCardView(
        card: card, runId: runId, label: label, fallbackRepo: repo, staleSince: feed.stale ? feed.lastRead : nil,
        lastRead: feed.lastRead)
    } else if feed.failed {
      CiRunCardView(
        card: ArgusProtocol.CiRunCard(repo: repo, rows: [], unavailable: .notFound), runId: runId, label: label,
        fallbackRepo: repo)
    } else {
      ReferencePlaceholder(kind: .ciRun)
    }
  }
}

/// A run card as last read: the run in its surface, opening on a click, or the compact row that says
/// why there's no run.
public struct CiRunCardView: View {
  @Environment(\.theme) private var theme
  @Environment(\.openCiRun) private var openCiRun
  @Environment(\.openURL) private var openURL
  let card: ArgusProtocol.CiRunCard
  let runId: Int
  let label: String
  let fallbackRepo: String?
  /// Set when reads stopped landing.
  let staleSince: Date?
  let lastRead: Date?

  public init(
    card: ArgusProtocol.CiRunCard, runId: Int, label: String = "", fallbackRepo: String? = nil,
    staleSince: Date? = nil, lastRead: Date? = nil
  ) {
    self.card = card
    self.runId = runId
    self.label = label
    self.fallbackRepo = fallbackRepo
    self.staleSince = staleSince
    self.lastRead = lastRead
  }

  private var repo: String? { card.repo ?? fallbackRepo }

  public var body: some View {
    if let run = card.run, card.unavailable == nil || card.unavailable == .rateLimited {
      let rows = CiCards.rows(of: card)
      // Rate-limited: the run as last read, waiting for a read to land.
      let stale = staleSince ?? (card.unavailable == .rateLimited ? lastRead ?? Date() : nil)
      CiTicking(ticking: run.status.isActive && stale == nil) { now in
        CiRunCardBody(run: run, rows: rows, now: now, staleSince: stale) { row in
          open(CiRunTarget(
            sessionId: card.sessionId, repo: repo, runId: row.runId.map { Int($0) } ?? runId,
            jobId: row.jobId.map { Int($0) }, url: row.url))
        }
      }
      .padding(theme.space)
      .frame(maxWidth: .infinity, alignment: .leading)
      .cardSurface()
      .contentShape(.rect)
      .onTapGesture { open(target) }
      .clickable()
      .focusable()
      .onKeyPress(.return) {
        open(target)
        return .handled
      }
      .accessibilityAction(named: "Open") { open(target) }
    } else {
      CiCardUnavailableRow(reason: card.unavailable ?? .notFound, label: label, openOnGitHub: gitHub)
    }
  }

  private var target: CiRunTarget {
    CiRunTarget(sessionId: card.sessionId, repo: repo, runId: runId, url: card.run?.url)
  }

  private var gitHub: (() -> Void)? {
    guard let url = repo.flatMap({ CiCards.githubURL(repo: $0, runId: runId) }) else { return nil }
    return { openURL(url) }
  }

  private func open(_ target: CiRunTarget) {
    if let openCiRun { return openCiRun(target) }
    if case .web(let url) = target.destination { openURL(url) }
  }
}

/// A pull request's checks as job rows and a progress bar, while some are pending or failing.
struct CiChecksLiveRows: View {
  @Environment(HostStore.self) private var host
  @Environment(\.openCiRun) private var openCiRun
  @Environment(\.openURL) private var openURL
  @Environment(\.ciCardSource) private var source
  @Environment(\.theme) private var theme
  let repo: String
  let number: Int
  let sessionId: String?
  @State private var feed: CiCardFeed<ArgusProtocol.CiChecksCard>

  init(repo: String, number: Int, sessionId: String?) {
    self.repo = repo
    self.number = number
    self.sessionId = sessionId
    _feed = State(initialValue: CiCardFeed(key: HostStore.ciChecksCardKey(repo: repo, number: number, sessionId: nil)))
  }

  var body: some View {
    // A stack, not a Group: a Group with nothing in it never runs its task.
    VStack(alignment: .leading, spacing: 8) {
      if let card = feed.card, card.unavailable == nil || card.unavailable == .rateLimited, CiCards.needsRows(card.rows) {
        CiTicking(ticking: CiCards.isActive(card) && !feed.stale) { now in
          VStack(alignment: .leading, spacing: 8) {
            if CiCards.isActive(card) {
              HStack(spacing: 10) {
                CiProgressBar(segments: CiCards.segments(card.rows))
                Text(CiCards.progressLabel(card.rows, noun: "check"))
                  .font(.scaled(size: 12).monospacedDigit())
                  .foregroundStyle(theme.textSecondary)
                  .fixedSize()
              }
            }
            CiJobRowList(rows: card.rows, now: now, noun: "check") { row in
              open(CiRunTarget(
                sessionId: card.sessionId, repo: card.repo ?? repo, runId: row.runId.map { Int($0) },
                jobId: row.jobId.map { Int($0) }, url: row.url))
            }
          }
        }
      }
    }
    .followingWhileVisible { [host, repo, number, sessionId, source] in
      await feed.follow(
        read: { try await host.ciChecksCard(repo: repo, number: number, sessionId: sessionId, source: source) },
        isActive: CiCards.isActive, isThrottled: { $0.unavailable == .rateLimited })
    }
  }

  private func open(_ target: CiRunTarget) {
    if let openCiRun { return openCiRun(target) }
    if case .web(let url) = target.destination { openURL(url) }
  }
}

/// Under a shell call that watches CI (`gh run watch`, `gh pr checks --watch`): the run's card, or the
/// pull request's card with its live checks, from the moment the call starts.
struct WatchedCiSlot: View {
  @Environment(HostStore.self) private var host
  let agentKey: String
  let call: RemoteToolCall

  private var watched: WatchedCi? {
    guard call.name == "Bash", let command = call.input["command"]?.stringValue else { return nil }
    return WatchedCi(command: command)
  }

  var body: some View {
    if let watched {
      let session = host.statusByAgent[agentKey]?.sessionId
      Group {
        switch watched {
        case .run(let repo, let runId):
          CiRunLiveCard(repo: repo, sessionId: session, runId: runId)
        case .checks(let repo, let number):
          WatchedChecksCard(repo: repo, number: number, sessionId: session)
        }
      }
      .environment(\.ciCardSource, .toolCall)
      .environment(\.transcriptSessionId, session)
    }
  }
}

/// `gh pr checks --watch`: finds the pull request (the session branch's when the command names none),
/// then draws its reference card, which lists the live checks.
private struct WatchedChecksCard: View {
  @Environment(HostStore.self) private var host
  let repo: String?
  let number: Int?
  let sessionId: String?
  @State private var feed: CiCardFeed<ArgusProtocol.CiChecksCard>

  init(repo: String?, number: Int?, sessionId: String?) {
    self.repo = repo
    self.number = number
    self.sessionId = sessionId
    _feed = State(initialValue: CiCardFeed(key: HostStore.ciChecksCardKey(repo: repo, number: number, sessionId: sessionId)))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let card = feed.card, let repo = card.repo, let number = card.number {
        ReferenceCards([EntityReference(.pullRequest(repo: repo, number: Int(number)), label: "")])
      } else if let card = feed.card, let reason = card.unavailable {
        CiCardUnavailableRow(reason: reason, label: "", checks: true, openOnGitHub: nil)
      } else if feed.card == nil, !feed.failed {
        ReferencePlaceholder(kind: .pullRequest)
      }
    }
    // Only to find the pull request: its card's rows read the checks from then on.
    .task(id: "\(repo ?? "")#\(number ?? 0)") { [host, repo, number, sessionId] in
      await feed.follow(
        read: { try await host.ciChecksCard(repo: repo, number: number, sessionId: sessionId, source: .toolCall) },
        isActive: { _ in false })
    }
  }
}
