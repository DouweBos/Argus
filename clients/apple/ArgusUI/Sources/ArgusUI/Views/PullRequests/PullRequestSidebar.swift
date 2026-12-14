import ArgusCore
import SwiftUI

/// The Overview's side column (or the phone's Details section): activity, people,
/// labels, linked issues, the stack, the branch, then the lifecycle actions. An empty
/// section keeps its title and says "None", so the layout holds still between PRs.
public struct PullRequestSidebar: View {
  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  let activity: String
  let actions: PullRequestOverviewActions
  let showNew: () -> Void

  public init(
    _ pr: PullRequestOverview, activity: String, actions: PullRequestOverviewActions, showNew: @escaping () -> Void
  ) {
    self.pr = pr
    self.activity = activity
    self.actions = actions
    self.showNew = showNew
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      section("Activity") {
        Button(action: showNew) {
          Text(activity).font(.scaled(size: 12)).foregroundStyle(activity.hasPrefix("No") ? theme.textMuted : theme.accent)
        }
        .buttonStyle(.argusPlain)
        .disabled(pr.lastVisitedAt == nil || activity.hasPrefix("No"))
      }
      section("Reviewers", empty: pr.reviewers.isEmpty) {
        ForEach(pr.reviewers) { reviewer in
          personRow(reviewer.person) { reviewerState(reviewer.state) }
        }
      }
      section("Assignees", empty: pr.assignees.isEmpty) {
        ForEach(pr.assignees) { personRow($0) { EmptyView() } }
      }
      section("Labels", empty: pr.labels.isEmpty) {
        ChipFlowLayout(spacing: 4, lineSpacing: 4) {
          ForEach(pr.labels, id: \.self) { Badge(label: $0) }
        }
      }
      section("Linked issues", empty: pr.linkedIssues.isEmpty) {
        ForEach(pr.linkedIssues) { issue in
          linkRow(
            icon: Image(systemName: Icon.issue).foregroundStyle(theme.accent), key: issue.identifier, title: issue.title
          ) { actions.openIssue(issue) }
        }
      }
      stack("Stacked on", pr.stackedOn)
      stack("Stacked by", pr.stackedBy)
      section("Branch") {
        HStack(spacing: 6) {
          Text(pr.headRef).font(.scaled(size: 12, design: .monospaced)).lineLimit(1).truncationMode(.middle)
            .textSelection(.enabled)
          Spacer(minLength: 4)
          Button {
            Clipboard.copy(pr.headRef)
          } label: {
            Image(systemName: "doc.on.doc").font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
          }
          .buttonStyle(.argusPlain)
          .help("Copy branch name")
          .accessibilityLabel("Copy branch name")
        }
        if let checkOut = actions.checkOutBranch, pr.isOpen {
          Button("Check out in a session", action: checkOut).buttonStyle(.accentLink).controlSize(.small)
        }
      }
      section("Participants", empty: pr.participants.isEmpty) {
        ChipFlowLayout(spacing: 4, lineSpacing: 4) {
          ForEach(pr.participants) { PersonAvatar($0, size: 22).help($0.login) }
        }
      }
      lifecycle
    }
  }

  @ViewBuilder private var lifecycle: some View {
    if pr.isOpen, actions.markReady != nil || actions.close != nil {
      VStack(alignment: .leading, spacing: 8) {
        if pr.isDraft, let markReady = actions.markReady {
          Button(action: markReady) { Label("Mark ready for review", systemImage: "eye") }
            .buttonStyle(.argusPlain).font(.scaled(size: 12))
        }
        if let close = actions.close {
          Button(action: close) { Label("Close \(pr.isGitLab ? "merge" : "pull") request", systemImage: "xmark.circle") }
            .buttonStyle(.argusPlain).font(.scaled(size: 12)).foregroundStyle(theme.error)
        }
      }
      .padding(.vertical, 12)
    }
  }

  @ViewBuilder private func stack(_ title: String, _ links: [PullRequestOverview.Link]) -> some View {
    section(title, empty: links.isEmpty) {
      ForEach(links) { link in
        linkRow(icon: PullRequestGlyph(state: link.state, isDraft: link.isDraft), key: "#\(link.number)", title: link.title) {
          actions.openPullRequest(link)
        }
      }
    }
  }

  private func section(_ title: String, empty: Bool = false, @ViewBuilder content: () -> some View) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title).font(.scaled(size: 11, weight: .semibold)).foregroundStyle(theme.textSecondary)
      if empty {
        Text("None").font(.scaled(size: 12)).foregroundStyle(theme.textMuted)
      } else {
        content()
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 12)
    .overlay(alignment: .bottom) { Rectangle().fill(theme.borderSubtle).frame(height: 0.5) }
  }

  private func personRow(_ person: PullRequestOverview.Person, @ViewBuilder trailing: () -> some View) -> some View {
    HStack(spacing: 6) {
      PersonAvatar(person, size: 18)
      Text(person.login).font(.scaled(size: 12)).lineLimit(1)
      Spacer(minLength: 4)
      trailing()
    }
  }

  @ViewBuilder private func reviewerState(_ state: PullRequestOverview.ReviewerState) -> some View {
    switch state {
    case .approved:
      Image(systemName: "checkmark").foregroundStyle(theme.success).help("Approved").accessibilityLabel("Approved")
    case .changesRequested:
      Image(systemName: "plusminus").foregroundStyle(theme.error).help("Changes requested")
        .accessibilityLabel("Changes requested")
    case .commented:
      Image(systemName: "text.bubble").foregroundStyle(theme.textMuted).help("Commented").accessibilityLabel("Commented")
    case .dismissed:
      Image(systemName: "minus.circle").foregroundStyle(theme.textMuted).help("Dismissed").accessibilityLabel("Dismissed")
    case .requested:
      Text("requested").font(.scaled(size: 11)).foregroundStyle(theme.textMuted)
    }
  }

  private func linkRow(icon: some View, key: String, title: String?, open: @escaping () -> Void) -> some View {
    Button(action: open) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        icon.font(.scaled(size: 11))
        Text(key).font(.scaled(size: 12, weight: .medium)).foregroundStyle(theme.text)
        if let title {
          Text(title).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary).lineLimit(2)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
  }
}

/// The sidebar folded into one row of chips under the merge box, for a narrow window.
public struct PullRequestSidebarChips: View {
  let pr: PullRequestOverview
  let activity: String
  let actions: PullRequestOverviewActions
  let showNew: () -> Void

  public init(
    _ pr: PullRequestOverview, activity: String, actions: PullRequestOverviewActions, showNew: @escaping () -> Void
  ) {
    self.pr = pr
    self.activity = activity
    self.actions = actions
    self.showNew = showNew
  }

  public var body: some View {
    ChipFlowLayout(spacing: 6, lineSpacing: 6) {
      Chip(label: activity, icon: "clock", action: pr.lastVisitedAt == nil ? nil : showNew)
      Chip(label: PullRequestCells.reviews(pr), icon: "person.2")
      if !pr.assignees.isEmpty {
        Chip(label: pr.assignees.map(\.login).joined(separator: ", "), icon: "person")
      }
      ForEach(pr.labels, id: \.self) { Chip(label: $0, icon: "tag") }
      ForEach(pr.linkedIssues) { issue in
        Chip(label: issue.identifier, icon: Icon.issue) { actions.openIssue(issue) }
      }
      ForEach(pr.stackedOn) { link in
        Chip(label: "On #\(link.number)", icon: "square.stack") { actions.openPullRequest(link) }
      }
      ForEach(pr.stackedBy) { link in
        Chip(label: "Under #\(link.number)", icon: "square.stack") { actions.openPullRequest(link) }
      }
      Chip(label: pr.headRef, icon: Icon.branch, mono: true) { Clipboard.copy(pr.headRef) }
      if !pr.participants.isEmpty {
        Chip(label: "\(pr.participants.count) participants", icon: "person.3")
      }
    }
  }
}
