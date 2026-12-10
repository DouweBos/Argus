import ArgusCore
import SwiftUI

/// One session as a row: a dot when something's happening, its title, a line
/// for setup, errors or its status note, its set status, and how long ago its agents were last active. The Mac
/// sidebar and the phone's project list and iPad sidebar all draw it.
public struct SessionRow: View {
  @Environment(\.theme) private var theme
  let activity: SessionActivity
  let git: RemoteGitStatus?
  /// The phone also says which branch and how many agents, since it has no hover card.
  var detailed: Bool
  /// On a selected iPad sidebar row: the system colours its labels for the fill, tinted or greyed.
  var selected: Bool
  /// A line under the title once ready, as a list across projects names the project.
  var caption: String?
  /// Replaces the session's own title, as a compare run's slot rows name their runner.
  var title: String?
  /// Levels under a parent row: a compare run's header, or the session it's stacked on.
  var indent: Int
  /// Stacked on another session: an arrow sits in the last indent level's gutter.
  var stacked: Bool

  public init(
    session: RemoteSession, agents: [RemoteAgentStatus], git: RemoteGitStatus? = nil, detailed: Bool = false,
    selected: Bool = false, caption: String? = nil, title: String? = nil, indent: Int = 0, stacked: Bool = false
  ) {
    activity = SessionActivity(session: session, agents: agents)
    self.git = git
    self.detailed = detailed
    self.selected = selected
    self.caption = caption
    self.title = title
    self.indent = indent
    self.stacked = stacked && indent > 0
  }

  private var session: RemoteSession { activity.session }

  public var body: some View {
    HStack(spacing: Self.spacing) {
      StatusDot(tone: activity.tone, pulse: activity.isBusy && !session.isDriveMissing)
        .opacity(activity.showsDot ? 1 : 0)
        .frame(width: 8)
      VStack(alignment: .leading, spacing: detailed ? 2 : 1) {
        HStack(spacing: 4) {
          Text(title ?? activity.title)
            .font(Self.titleFont)
            .foregroundStyle(selected ? AnyShapeStyle(.primary) : AnyShapeStyle(theme.text))
            .lineLimit(1)
          if session.notificationsMuted == true { MutedGlyph(font: Self.detailFont) }
        }
        if let detail {
          Text(detail)
            .font(Self.detailFont)
            .foregroundStyle(selected ? AnyShapeStyle(.secondary) : AnyShapeStyle(session.status == .error && !session.isUnavailable ? theme.error : theme.textMuted))
            .lineLimit(1)
        }
      }
      .layoutPriority(1)
      Spacer(minLength: 4)
      trailing
    }
    .padding(.vertical, detailed ? 2 : 4)
    .padding(.leading, CGFloat(indent) * Self.indentStep)
    // In the last indent level's gutter, so a stacked child lines up with a compare slot.
    .overlay(alignment: .leading) {
      if stacked {
        Image(systemName: Icon.stacked)
          .font(Self.detailFont)
          .foregroundStyle(theme.textMuted)
          .frame(width: Self.indentStep, alignment: .leading)
          .offset(x: CGFloat(indent - 1) * Self.indentStep)
          .accessibilityLabel("Stacked")
      }
    }
    .opacity(session.isDriveMissing ? 0.5 : session.isPaused ? 0.75 : 1)
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder private var trailing: some View {
    if let fraction = session.progress?.fraction, session.status != .ready {
      ProgressView(value: fraction).progressViewStyle(.circular).controlSize(.mini)
    } else if session.pauseTransition != nil {
      ProgressView().progressViewStyle(.circular).controlSize(.mini)
    } else if session.isPaused {
      Image(systemName: Icon.pauseSession).font(Self.detailFont).foregroundStyle(theme.textMuted)
        .accessibilityLabel("Paused")
    } else if session.isDriveMissing {
      Image(systemName: Icon.drive).font(Self.detailFont).foregroundStyle(theme.textMuted)
    } else {
      HStack(spacing: 8) {
        if session.isSnoozed() {
          Image(systemName: Icon.snooze)
            .font(Self.detailFont)
            .foregroundStyle(theme.textMuted)
            .accessibilityLabel("Snoozed")
        }
        if let status = session.workflowStatus {
          SessionStatusGlyph(status, size: Self.prIconSize)
            .help(status.title)
        }
        if let git { SyncCounts(status: git, font: Self.detailFont) }
        if let layers = session.stackLayers, layers > 1 {
          Label("\(layers)", systemImage: "square.stack.3d.up")
            .labelStyle(StackLayersLabelStyle())
            .font(Self.detailFont.monospacedDigit())
            .foregroundStyle(selected ? AnyShapeStyle(.secondary) : AnyShapeStyle(theme.textMuted))
            .help("\(layers) layers in its branch stack")
            .accessibilityLabel("\(layers) stack layers")
        }
        if let pullRequest = session.pullRequest {
          PullRequestStateIcon(pullRequest, size: Self.prIconSize, watching: session.pullRequestWatched == true)
            #if os(macOS)
              .contextMenu { PullRequestWatchButton(session: session) }
            #endif
        }
        if detailed, let git, let additions = git.diffAdditions, let deletions = git.diffDeletions {
          ChangeCounts(additions: additions, deletions: deletions)
        }
        if let lastActive = activity.lastActive {
          Text(ChromeText.shortAge(lastActive))
            .font(Self.detailFont.monospacedDigit())
            .foregroundStyle(selected ? AnyShapeStyle(.secondary) : AnyShapeStyle(theme.textMuted))
            // The title truncates first; an age broken across lines reads as nothing.
            .fixedSize()
        }
      }
    }
  }

  /// Paused, setup, an error or a missing drive; when detailed, otherwise the branch and agent count.
  private var detail: String? {
    if let paused = SessionActivity.pauseLabel(session) {
      return [paused, session.pauseError].compactMap { $0 }.joined(separator: " · ")
    }
    if session.isUnavailable { return "\(session.unavailableVolume ?? "Drive") unavailable" }
    if session.status != .ready { return activity.statusText }
    let note = session.statusNote
    guard detailed else { return [caption, note].compactMap { $0 }.joined(separator: " · ").nilIfEmpty }
    let parts = [caption, note, activity.subtitle, activity.statusText].compactMap { $0 }
    return parts.isEmpty ? nil : parts.joined(separator: " · ")
  }

  #if os(iOS)
    private static let spacing: CGFloat = 10
    /// One indent level, shared by stacked sessions and compare slots.
    static let indentStep: CGFloat = 16
    private static let prIconSize: CGFloat = 14
    private static var titleFont: Font { .scaled(.body) }
    private static var detailFont: Font { .scaled(.footnote) }
  #else
    private static let spacing: CGFloat = 6
    /// One indent level, shared by stacked sessions and compare slots.
    static let indentStep: CGFloat = 14
    private static let prIconSize: CGFloat = 12
    private static var titleFont: Font { .scaled(size: 13) }
    private static var detailFont: Font { .scaled(size: 11) }
  #endif
}

/// A compact icon-then-count label, as the row's other trailing counts read.
private struct StackLayersLabelStyle: LabelStyle {
  func makeBody(configuration: Configuration) -> some View {
    HStack(spacing: 2) {
      configuration.icon
      configuration.title
    }
    .lineLimit(1)
    .fixedSize()
  }
}

/// A `SessionFact`'s value: plain, a monospaced ref, change counts, an age or a pull request link.
public struct SessionFactValue: View {
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  let fact: SessionFact
  var size: CGFloat?

  /// `size` fixes the type, as the Mac's hover card does; nil takes the surrounding font.
  public init(_ fact: SessionFact, size: CGFloat? = nil) {
    self.fact = fact
    self.size = size
  }

  public var body: some View {
    switch fact.value {
    case .changes(let additions, let deletions):
      ChangeCounts(additions: additions, deletions: deletions)
    case .text(let text): label(text, mono: false)
    case .ref(let ref): label(ref, mono: true)
    case .age(let millis): label("\(ChromeText.shortAge(millis)) ago", mono: false)
    case .pullRequest(let pr): pullRequest(pr)
    }
  }

  private func pullRequest(_ pr: RemoteSessionPullRequest) -> some View {
    Button {
      if let url = URL(string: pr.url) { openURL(url) }
    } label: {
      HStack(spacing: 4) {
        PullRequestStateIcon(pr, size: size ?? 12, opensPullRequest: false)
        Text(PullRequestLabels.ref(number: pr.number, url: pr.url))
          .font(size.map { .scaled(size: $0) })
          .foregroundStyle(theme.accent)
      }
    }
    .buttonStyle(.argusPlain)
    .help(PullRequestLabels.openOn(pr.url))
    .accessibilityLabel(PullRequestLabels.state(pr))
    .accessibilityHint("Opens it on \(PullRequestLabels.host(pr.url))")
  }

  private func label(_ text: String, mono: Bool) -> some View {
    Text(text)
      .font(size.map { mono ? .scaled(size: $0).monospaced() : .scaled(size: $0) } ?? (mono ? .body.monospaced() : nil))
      .foregroundStyle(color)
      .lineLimit(2)
      .truncationMode(.middle)
  }

  private var color: Color {
    switch fact.emphasis {
    case .none: theme.textSecondary
    case .warning: theme.warning
    case .danger: theme.error
    }
  }
}
