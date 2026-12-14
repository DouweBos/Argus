import ArgusCore
import SwiftUI

/// The Overview's timeline on a thin rail: comment and review cards, commits as rows on
/// the rail itself, and the "New" divider. Nothing in it is ever folded.
public struct PullRequestTimelineView: View {
  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  let timeline: PullRequestTimeline
  let actions: PullRequestOverviewActions
  let canReact: Bool

  /// Where the rail runs, from the leading edge.
  static let railX: CGFloat = 20

  public init(
    _ pr: PullRequestOverview, timeline: PullRequestTimeline, actions: PullRequestOverviewActions, canReact: Bool
  ) {
    self.pr = pr
    self.timeline = timeline
    self.actions = actions
    self.canReact = canReact
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      ForEach(timeline.entries) { entry in
        switch entry {
        case .comment(let comment):
          PullRequestCommentCard(pr: pr, comment: comment, actions: actions, canReact: canReact)
        case .commits(let commits):
          VStack(alignment: .leading, spacing: 2) {
            ForEach(commits) { PullRequestCommitRow(commit: $0, open: actions.open) }
          }
        case .newDivider:
          NewDivider().id(PullRequestTimelineView.newAnchor)
        }
      }
    }
    .background(alignment: .topLeading) {
      Rectangle().fill(theme.border).frame(width: 1.5).padding(.leading, Self.railX).accessibilityHidden(true)
    }
  }

  /// Scroll target for the sidebar's Activity line.
  public static let newAnchor = "pull-request-new-divider"
}

private struct NewDivider: View {
  @Environment(\.theme) private var theme

  var body: some View {
    HStack(spacing: 8) {
      Rectangle().fill(theme.error.opacity(0.6)).frame(height: 1)
      Text("New").font(.scaled(size: 11, weight: .semibold)).foregroundStyle(theme.error)
        .padding(.horizontal, 6).padding(.vertical, 1)
        .overlay(Capsule().stroke(theme.error.opacity(0.6), lineWidth: 1))
    }
    .background(theme.bg)
    .accessibilityElement(children: .combine)
    .accessibilityLabel("New since your last visit")
  }
}

/// A commit on the rail: icon, avatar, subject, time, short SHA and Copy.
public struct PullRequestCommitRow: View {
  @Environment(\.theme) private var theme
  let commit: PullRequestOverview.Commit
  let open: (String) -> Void

  public init(commit: PullRequestOverview.Commit, open: @escaping (String) -> Void) {
    self.commit = commit
    self.open = open
  }

  public var body: some View {
    HStack(spacing: 8) {
      Image(systemName: "smallcircle.filled.circle")
        .font(.scaled(size: 11))
        .foregroundStyle(theme.textMuted)
        .frame(width: 18, height: 18)
        .background(theme.bg, in: Circle())
        .padding(.leading, PullRequestTimelineView.railX - 8.25)
      PersonAvatar(commit.author, size: 16)
      Text(commit.subject).font(.scaled(size: 12)).lineLimit(1).truncationMode(.tail)
      Text(RelativeTime.text(commit.date)).font(.scaled(size: 11)).foregroundStyle(theme.textMuted).lineLimit(1)
        .layoutPriority(1)
      Spacer(minLength: 8)
      Button(commit.shortOid) { open(commit.url) }
        .buttonStyle(.argusPlain)
        .font(.scaled(size: 11, design: .monospaced))
        .foregroundStyle(theme.textSecondary)
        .help("Open the commit")
      Button {
        Clipboard.copy(commit.oid)
      } label: {
        Image(systemName: "doc.on.doc").font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
      }
      .buttonStyle(.argusPlain)
      .help("Copy SHA")
      .accessibilityLabel("Copy SHA")
    }
    .frame(minHeight: 24)
  }
}

/// A comment or review: header strip, full body, line comments, reactions.
public struct PullRequestCommentCard: View {
  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  let comment: PullRequestOverview.Comment
  let actions: PullRequestOverviewActions
  let canReact: Bool

  public init(
    pr: PullRequestOverview, comment: PullRequestOverview.Comment, actions: PullRequestOverviewActions,
    canReact: Bool
  ) {
    self.pr = pr
    self.comment = comment
    self.actions = actions
    self.canReact = canReact
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      header
      Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
      VStack(alignment: .leading, spacing: 10) {
        let blocks = comment.displayBlocks
        if !blocks.isEmpty { PullRequestTextBlocksView(blocks) }
        ForEach(comment.inline) { InlineCommentRow(comment: $0, open: actions.open) }
        PullRequestReactionsBar(
          comment.reactions,
          toggle: canReact ? { content, reacted in actions.react(comment.id, content, reacted) } : nil)
      }
      .padding(12)
    }
    .background(theme.bgSecondary)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall, style: .continuous).strokeBorder(theme.border, lineWidth: 0.5))
  }

  private var header: some View {
    HStack(spacing: 6) {
      PersonAvatar(comment.author, size: 20)
      Text(comment.author?.login ?? "someone").font(.scaled(size: 12, weight: .semibold)).lineLimit(1)
      Text(RelativeTime.text(comment.createdAt)).font(.scaled(size: 11)).foregroundStyle(theme.textMuted).lineLimit(1)
      if let edited = comment.lastEditedBy {
        Text("· edited by \(edited)").font(.scaled(size: 11)).foregroundStyle(theme.textMuted).lineLimit(1)
      }
      Spacer(minLength: 6)
      if let state = comment.reviewState, let badge = ReviewBadge.label(state) {
        Badge(label: badge.0, tone: badge.1)
      }
      if comment.isAuthor { Badge(label: "Author") }
      Menu {
        if let url = comment.url {
          Button("Copy Link") { Clipboard.copy(url) }
        }
        Button("Quote Reply") { actions.quote(comment.body) }
        if let url = comment.url {
          Button(PullRequestLabels.openOn(pr.url).replacingOccurrences(of: "Open on", with: "View on")) { actions.open(url) }
        }
      } label: {
        Image(systemName: "ellipsis").font(.scaled(size: 12)).foregroundStyle(theme.textSecondary)
          .frame(width: 22, height: 18)
      }
      .menuStyle(.button)
      .buttonStyle(.argusPlain)
      .menuIndicator(.hidden)
      .fixedSize()
      .clickable()
      .accessibilityLabel("More")
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .background(theme.bgTertiary.opacity(0.5))
  }
}

/// A review's line comment: `file:line`, its first line, View.
private struct InlineCommentRow: View {
  @Environment(\.theme) private var theme
  let comment: PullRequestOverview.InlineComment
  let open: (String) -> Void

  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: comment.resolved ? "checkmark.bubble" : "text.bubble")
        .font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
      if let location = comment.location {
        Text(location).font(.scaled(size: 11, design: .monospaced)).foregroundStyle(theme.textSecondary).lineLimit(1)
          .truncationMode(.head)
      }
      Text(comment.body.components(separatedBy: "\n").first ?? "").font(.scaled(size: 12)).lineLimit(1)
      Spacer(minLength: 6)
      Button("View") { open(comment.url) }.buttonStyle(.accentLink).controlSize(.small)
    }
  }
}
