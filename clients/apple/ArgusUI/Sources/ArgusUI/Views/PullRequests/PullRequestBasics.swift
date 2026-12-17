import ArgusCore
import SwiftUI

/// What a pull request's Overview can ask of the screen around it. Every platform wires
/// these to its store, navigation and confirmations; nil hides the control.
public struct PullRequestOverviewActions {
  public var react: (_ subjectId: String, _ content: Reaction.Content, _ reacted: Bool) -> Void
  public var open: (_ url: String) -> Void
  public var openPullRequest: (PullRequestOverview.Link) -> Void
  public var openIssue: (PullRequestOverview.LinkedIssue) -> Void
  public var verdict: (PullRequestVerdict.Action) -> Void
  public var openChecks: () -> Void
  public var quote: (String) -> Void
  public var checkOutBranch: (() -> Void)?
  public var markReady: (() -> Void)?
  public var close: (() -> Void)?
  /// "Bypass rules and merge": asks for the strategy, then merges as an admin.
  public var bypass: (() -> Void)?

  public init(
    react: @escaping (String, Reaction.Content, Bool) -> Void,
    open: @escaping (String) -> Void,
    openPullRequest: @escaping (PullRequestOverview.Link) -> Void,
    openIssue: @escaping (PullRequestOverview.LinkedIssue) -> Void,
    verdict: @escaping (PullRequestVerdict.Action) -> Void,
    openChecks: @escaping () -> Void,
    quote: @escaping (String) -> Void,
    checkOutBranch: (() -> Void)? = nil,
    markReady: (() -> Void)? = nil,
    close: (() -> Void)? = nil,
    bypass: (() -> Void)? = nil
  ) {
    self.react = react
    self.open = open
    self.openPullRequest = openPullRequest
    self.openIssue = openIssue
    self.verdict = verdict
    self.openChecks = openChecks
    self.quote = quote
    self.checkOutBranch = checkOutBranch
    self.markReady = markReady
    self.close = close
    self.bypass = bypass
  }

  /// Nothing happens: for the gallery.
  public static var none: PullRequestOverviewActions {
    PullRequestOverviewActions(
      react: { _, _, _ in }, open: { _ in }, openPullRequest: { _ in }, openIssue: { _ in }, verdict: { _ in },
      openChecks: {}, quote: { _ in })
  }
}

/// A person's avatar, or their initials, from a code host login.
public struct PersonAvatar: View {
  let person: PullRequestOverview.Person?
  let size: CGFloat

  public init(_ person: PullRequestOverview.Person?, size: CGFloat = 20) {
    self.person = person
    self.size = size
  }

  public var body: some View {
    AccountAvatar(
      profile: person.map { AccountProfile(firstName: $0.login, imageURL: $0.avatarURL) }, size: size)
  }
}

/// GitHub's glyph for a pull request's state, in its colour.
public struct PullRequestGlyph: View {
  @Environment(\.theme) private var theme
  let state: String
  let isDraft: Bool
  var size: CGFloat

  public init(state: String, isDraft: Bool, size: CGFloat = 12) {
    self.state = state
    self.isDraft = isDraft
    self.size = size
  }

  public var body: some View {
    Image(Self.octicon(state: state, isDraft: isDraft), bundle: .module)
      .renderingMode(.template)
      .resizable()
      .frame(width: size, height: size)
      .foregroundStyle(Self.color(state: state, isDraft: isDraft, theme: theme))
      .accessibilityHidden(true)
  }

  static func octicon(state: String, isDraft: Bool) -> String {
    switch state.uppercased() {
    case "MERGED": "octicon-git-merge"
    case "CLOSED": "octicon-git-pull-request-closed"
    case "DRAFT": "octicon-git-pull-request-draft"
    default: isDraft ? "octicon-git-pull-request-draft" : "octicon-git-pull-request"
    }
  }

  static func color(state: String, isDraft: Bool, theme: Theme) -> Color {
    tint(state: state, isDraft: isDraft).color(in: theme)
  }

  static func tint(state: String, isDraft: Bool) -> EntityPillGlyph.Tint {
    switch state.uppercased() {
    case "MERGED": .prMerged
    case "CLOSED": .prClosed
    case "DRAFT": .prDraft
    default: isDraft ? .prDraft : .prOpen
    }
  }
}

extension PullRequestVerdict.Tone {
  var tone: Tone {
    switch self {
    case .danger: .danger
    case .warning: .warning
    case .muted: .muted
    case .success: .success
    case .accent: .accent
    case .merged: .prMerged
    }
  }
}

extension PullRequestVerdict {
  /// The verdict row's glyph.
  var symbol: String {
    switch kind {
    case .conflicts, .checksFailing, .changesRequested: "xmark.circle.fill"
    case .checksPending, .reviewRequired: "circle.lefthalf.filled"
    case .draft: "pencil.circle.fill"
    case .ready: "checkmark.circle.fill"
    case .merged: "arrow.triangle.merge"
    case .closed: "xmark.circle"
    }
  }

  /// The primary action's button title.
  public static func title(_ action: Action, gitLab: Bool) -> String {
    switch action {
    case .resolveInSession: "Resolve in a session"
    case .viewChecks: "View checks"
    case .readyForReview: "Ready for review"
    case .merge: "Merge"
    case .deleteBranch: "Delete branch"
    case .reopen: "Reopen"
    }
  }

  public static func closeTitle(gitLab: Bool) -> String {
    gitLab ? "Close merge request" : "Close pull request"
  }
}

/// A reviewer's verdict as a badge in a comment's header.
enum ReviewBadge {
  static func label(_ state: String) -> (String, Tone)? {
    switch state {
    case "APPROVED": ("Approved", .success)
    case "CHANGES_REQUESTED": ("Changes requested", .danger)
    case "COMMENTED": ("Reviewed", .muted)
    case "DISMISSED": ("Dismissed", .muted)
    default: nil
    }
  }
}

enum RelativeTime {
  static func text(_ date: Date?) -> String {
    date?.formatted(.relative(presentation: .named)) ?? ""
  }
}

/// GitHub's five-segment size bar: green for added lines, red for removed, grey for the rest.
public struct PullRequestSizeBar: View {
  @Environment(\.theme) private var theme
  let additions: Int
  let deletions: Int

  public init(additions: Int, deletions: Int) {
    self.additions = additions
    self.deletions = deletions
  }

  public var body: some View {
    let (added, removed) = Self.segments(additions: additions, deletions: deletions)
    HStack(spacing: 1.5) {
      ForEach(0..<5, id: \.self) { index in
        RoundedRectangle(cornerRadius: 1)
          .fill(index < added ? theme.success : index < added + removed ? theme.error : theme.border)
          .frame(width: 7, height: 7)
      }
    }
    .accessibilityHidden(true)
  }

  /// Green and red segments of five, as GitHub splits them.
  static func segments(additions: Int, deletions: Int) -> (Int, Int) {
    let total = additions + deletions
    guard total > 0 else { return (0, 0) }
    let filled = min(5, max(1, Int((Double(total) / 20).rounded(.up))))
    let added = Int((Double(additions) / Double(total) * Double(filled)).rounded())
    return (added, filled - added)
  }
}
