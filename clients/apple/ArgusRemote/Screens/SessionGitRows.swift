import ArgusUI
import SwiftUI

/// One session's git rows in its details: pull, push, its pull request and its
/// changes, where it merges. A cross-project session shows one per repository.
struct SessionGitRows: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(\.openURL) private var openURL
  let session: RemoteSession
  let label: String
  let open: (Route) -> Void

  @State private var pulling = false
  @State private var pushing = false
  /// GitHub's "create a pull request" link, when the last push printed one.
  @State private var createPullRequestURL: URL?

  private var git: RemoteGitStatus? { host.gitStatusBySession[session.id] }
  private var control: Bool { host.hasControl }
  private var ready: Bool { session.status == .ready && !session.isUnavailable }

  var body: some View {
    Group {
      if ready, control, (git?.behind ?? 0) > 0 || pulling {
        DetailsRowButton(title: pulling ? "Pulling" : "Pull", icon: "icloud.and.arrow.down", action: pull) {
          count("↓", git?.behind ?? 0)
        }
        .disabled(pulling)
      }
      if ready, control, session.pushLocked != true {
        let ahead = git?.ahead ?? 0
        DetailsRowButton(title: pushing ? "Pushing" : "Push", icon: "icloud.and.arrow.up", action: push) {
          count("↑", ahead)
        }
        .foregroundStyle(ahead == 0 ? theme.textMuted : theme.text)
        .disabled(pushing)
      }
      if let url = createPullRequestURL {
        DetailsRowButton(title: "Create pull request", icon: Icon.pullRequest, chevron: true) {
          openURL(url)
          createPullRequestURL = nil
        }
      }
      if let pr = session.pullRequest, pr.isOpen {
        DetailsRowButton(title: "Pull request #\(pr.number)", icon: Icon.pullRequest, chevron: true) {
          Telemetry.capture(.sessionUsed(action: .openPullRequest))
          openPullRequest(pr)
        } trailing: {
          if pr.state == .draft { MutedText("Draft") }
        }
      }
      if ready {
        DetailsRowButton(title: "Changes", icon: Icon.changes, chevron: true) {
          open(.changes(sessionId: session.id, label: label))
        } trailing: {
          SessionChangeCounts(git: git)
        }
      }
      if !session.isOutsideProjects {
        DetailsRowButton(title: "Actions", icon: Icon.play, chevron: true) {
          open(.actions(sessionId: session.id, label: label))
        }
      }
    }
    .task(id: session.id) {
      if session.isLinkedRepo, ready { await host.loadGitStatus(sessionId: session.id) }
    }
  }

  @ViewBuilder private func count(_ arrow: String, _ value: Int) -> some View {
    if value > 0 {
      Text("\(arrow)\(value)").font(.scaled(.footnote).monospacedDigit()).foregroundStyle(theme.textSecondary)
    }
  }

  /// In the app when the link names a GitHub pull request, else in the browser.
  private func openPullRequest(_ pr: RemoteSessionPullRequest) {
    let parts = URL(string: pr.url)?.pathComponents.filter { $0 != "/" } ?? []
    if parts.count >= 4, parts[2] == "pull" {
      open(.pullRequest(repo: "\(parts[0])/\(parts[1])", number: pr.number, label: "#\(pr.number)"))
    } else if let url = URL(string: pr.url) {
      openURL(url)
    }
  }

  private func push() {
    pushing = true
    Task {
      let result = await host.push(sessionId: session.id)
      pushing = false
      createPullRequestURL = result?.pr_url.flatMap(URL.init(string:))
    }
  }

  /// Fast-forwards when there's nothing local; otherwise rebases the unpushed commits onto upstream.
  private func pull() {
    pulling = true
    Task {
      _ = await host.pullCurrent(sessionId: session.id, strategy: .catchingUp(git))
      pulling = false
    }
  }
}

/// A repository's name over its git rows on a cross-project session, flagged when it's in conflict.
struct CrossProjectRepoHeader: View {
  @Environment(\.theme) private var theme
  let repo: CrossProjectRepo
  let conflicts: Int

  var body: some View {
    HStack(spacing: 6) {
      ProjectBadge(repo.name, key: repo.repoRoot, size: 14)
      Text(repo.name).lineLimit(1)
      Spacer(minLength: 4)
      if conflicts > 0 {
        Badge(label: conflicts == 1 ? "1 conflict" : "\(conflicts) conflicts", tone: .warning)
      } else if repo.session.map({ $0.status == .ready && !$0.isUnavailable }) != true,
        let state = CrossProjectRepoList.state(repo)
      {
        Badge(label: state.label, tone: state.tone)
      }
    }
  }
}

/// "+12 −3" when the diff says so, else how many files are dirty.
struct SessionChangeCounts: View {
  @Environment(\.theme) private var theme
  let git: RemoteGitStatus?

  var body: some View {
    if let additions = git?.diffAdditions, let deletions = git?.diffDeletions,
      ChangeCounts.hasChanges(additions: additions, deletions: deletions)
    {
      ChangeCounts(additions: additions, deletions: deletions)
    } else if let dirty = git?.dirtyCount, dirty > 0 {
      Text("\(dirty)").font(.scaled(.footnote).monospacedDigit()).foregroundStyle(theme.textSecondary)
    }
  }
}

/// A details row: rows that open a screen carry a chevron; rows that act in place don't.
struct DetailsRowButton<Trailing: View>: View {
  @Environment(\.theme) private var theme
  let title: String
  let icon: String
  var chevron = false
  let action: () -> Void
  let trailing: Trailing

  init(
    title: String, icon: String, chevron: Bool = false, action: @escaping () -> Void,
    @ViewBuilder trailing: () -> Trailing = { EmptyView() }
  ) {
    self.title = title
    self.icon = icon
    self.chevron = chevron
    self.action = action
    self.trailing = trailing()
  }

  var body: some View {
    Button(action: action) {
      HStack(spacing: 8) {
        Label(title, systemImage: icon).lineLimit(1)
        Spacer(minLength: 4)
        trailing
        if chevron { DetailsChevron() }
      }
      .contentShape(.rect)
    }
    .foregroundStyle(theme.text)
  }
}

struct DetailsChevron: View {
  @Environment(\.theme) private var theme

  var body: some View {
    Image(systemName: Icon.chevronRight)
      .font(.scaled(.footnote).weight(.semibold))
      .foregroundStyle(theme.textMuted)
      .accessibilityHidden(true)
  }
}
