import ArgusCore
import ArgusUI
import SwiftUI

/// One pull request in one column: the Overview (merge box, description, Details,
/// comments), then its checks and files. Writes need `control`.
struct PullRequestView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(PullRequestsStore.self) private var store
  @Environment(\.openEntityLink) private var openEntityLink

  let repo: String
  let number: Int
  let label: String

  @State private var comment = ""
  @State private var busy = false
  @AppStorage(RemoteMergeStrategy.preferenceKey) private var strategy: RemoteMergeStrategy = .squash
  @State private var confirmingMerge = false
  @State private var confirming: Confirm?
  @State private var lastVisit: Date?
  @State private var visitPinned = false
  @State private var files: [DiffFile]?
  @State private var filesFailure: String?
  @State private var viewed: ViewedFiles?

  private var detail: RemotePullRequestDetail? { store.detailById["\(repo)#\(number)"] }

  var body: some View {
    ScrollViewReader { proxy in
      Screen {
        if let error = store.error {
          Banner(text: PullRequestLabels.explain(error), tone: .danger)
        }
        if let detail {
          let pr = PullRequestOverview(detail)
          header(detail)
          if detail.changedFiles > 0 {
            Card {
              ReviewGuideLink(
                target: .pullRequest(repo: repo, number: number, headSha: detail.headSha), label: "#\(number) guide")
            }
          }
          PullRequestOverviewView(
            pr, lastVisit: lastVisit, layout: .phone, actions: actions(pr, proxy: proxy),
            canComment: host.hasControl, canReact: host.hasControl, busy: busy, draft: $comment,
            post: postComment, proxy: proxy)
          if !detail.checks.isEmpty { checks(detail).id(Self.checksAnchor) }
          filesSection
        } else {
          Loading(label: "Reading the pull request")
        }
      }
    }
    .navigationTitle(PullRequestLabels.windowTitle(repo: repo, number: number, url: detail?.url))
    .navigationBarTitleDisplayMode(.inline)
    .confirmationDialog("Merge \(ref)?", isPresented: $confirmingMerge, titleVisibility: .visible) {
      ForEach([strategy] + RemoteMergeStrategy.allCases.filter { $0 != strategy }, id: \.self) { choice in
        Button(choice.label) {
          strategy = choice
          merge()
        }
      }
    } message: {
      Text("On \(hostName). This can't be undone from here.")
    }
    .confirmationDialog(
      confirming.map(title) ?? "", isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }),
      titleVisibility: .visible, presenting: confirming
    ) { action in
      Button(button(action), role: action == .close || action == .deleteBranch ? .destructive : nil) { perform(action) }
    } message: { action in
      Text(message(action))
    }
    .task(id: number) {
      let marks = ViewedFiles(scope: .pullRequest(repo: repo, number: number), host: host)
      viewed = marks
      async let marksLoaded: Void = marks.load()
      async let filesLoaded: Void = loadFiles()
      await store.loadDetail(repo: repo, number: number)
      _ = await (marksLoaded, filesLoaded)
      if !visitPinned, let detail {
        visitPinned = true
        lastVisit = PullRequestOverview(detail).lastVisitedAt
        await store.markVisited(repo: repo, number: number)
      }
    }
    .liveRefresh(enabled: host.connection == .ready, every: .seconds(30)) {
      await store.loadDetail(repo: repo, number: number)
      // A push since flips viewed files to changed; GitHub decides which.
      await viewed?.load()
    }
  }

  static let checksAnchor = "pull-request-checks"
  var ref: String { PullRequestLabels.ref(number: number, url: detail?.url) }
  var hostName: String { PullRequestLabels.host(detail?.url) }

  private func header(_ detail: RemotePullRequestDetail) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        Badge(label: stateLabel(detail), tone: stateTone(detail))
        Text(detail.title).font(.scaled(size: 18, weight: .semibold)).foregroundStyle(theme.text)
      }
      HStack(spacing: 6) {
        let author = PullRequestOverview(detail).author
        PersonAvatar(author, size: 16)
        Text(author?.login ?? "Someone").fontWeight(.semibold)
        MutedText("\(detail.headRef) → \(detail.baseRef)", lineLimit: 1)
      }
      .font(.scaled(size: 12))
      HStack(spacing: 6) {
        if let opened = PullRequestOverview(detail).createdAt {
          MutedText("opened \(opened.formatted(.relative(presentation: .named)))")
        }
        Text("+\(detail.additions)").foregroundStyle(theme.success)
        Text("-\(detail.deletions)").foregroundStyle(theme.error)
        PullRequestSizeBar(additions: Int(detail.additions), deletions: Int(detail.deletions))
      }
      .font(.caption.monospacedDigit())
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func checks(_ detail: RemotePullRequestDetail) -> some View {
    Card {
      SectionHeader(title: "Checks", count: detail.checks.count)
      ForEach(detail.checks) { check in
        HStack(spacing: 8) {
          StatusDot(tone: tone(check), pulse: check.tone == .warning)
          BodyText(check.name, lineLimit: 1)
          Spacer(minLength: 4)
          MutedText(check.conclusion ?? check.status ?? "", lineLimit: 1)
        }
      }
    }
  }

  /// Every changed file, folded; a viewed one stays folded, as on GitHub.
  @ViewBuilder
  private var filesSection: some View {
    if let files, !files.isEmpty {
      SectionHeader(title: "Files", count: files.count)
      if let viewed {
        ViewedProgressBar(viewed: viewed.viewedCount(files.map(\.displayPath)), total: files.count)
        if let error = viewed.error { Banner(text: error, tone: .danger) }
      }
      ForEach(files) { file in
        FileDiffCard(file: file, viewed: viewed, canMarkViewed: host.hasControl)
      }
    } else if let filesFailure {
      MutedText("Couldn't load the files — \(filesFailure)")
    }
  }

  private func loadFiles() async {
    do {
      files = DiffParser.parse(try await store.diff(repo: repo, number: number))
      filesFailure = nil
    } catch where !HostStore.isQuiet(error) {
      filesFailure = HostStore.describe(error)
    } catch {}
  }

  private func stateLabel(_ detail: RemotePullRequestDetail) -> String {
    if detail.merged { return "merged" }
    if detail.isDraft { return "draft" }

    return detail.state.lowercased()
  }

  private func stateTone(_ detail: RemotePullRequestDetail) -> Tone {
    if detail.merged { return .accent }
    if detail.state == "CLOSED" { return .danger }

    return detail.isDraft ? .muted : .success
  }

  private func tone(_ check: RemotePullRequestCheck) -> Tone {
    switch check.tone {
    case .success: .success
    case .danger: .danger
    case .warning: .warning
    case .muted: .muted
    }
  }

  private func postComment() {
    busy = true
    Task {
      let body = comment.trimmingCharacters(in: .whitespacesAndNewlines)
      if await store.comment(repo: repo, number: number, body: body) {
        comment = ""
      }
      busy = false
    }
  }

  private func merge() {
    busy = true
    Task {
      await store.merge(repo: repo, number: number, strategy: strategy)
      busy = false
    }
  }
}

/// The Overview's actions on the phone: writes go through the store, each confirmed naming the code host.
extension PullRequestView {
  enum Confirm: Identifiable {
    case ready, reopen, deleteBranch, close
    var id: Self { self }
  }

  fileprivate func actions(_ pr: PullRequestOverview, proxy: ScrollViewProxy) -> PullRequestOverviewActions {
    let control = host.hasControl
    return PullRequestOverviewActions(
      react: { subject, content, reacted in
        Task {
          await store.toggleReaction(
            repo: repo, number: number, subjectId: subject, content: content, reacted: reacted)
        }
      },
      open: { url in if let url = URL(string: url) { UIApplication.shared.open(url) } },
      openPullRequest: { open("argus://pull-requests/\($0.repo)/\($0.number)") },
      openIssue: { issue in
        if let link = issue.argusURL { open(link) } else if let url = URL(string: issue.url) {
          UIApplication.shared.open(url)
        }
      },
      verdict: { verdict($0, proxy: proxy) },
      openChecks: { withAnimation(.snappy) { proxy.scrollTo(Self.checksAnchor, anchor: .top) } },
      quote: { body in
        let quoted = body.split(separator: "\n", omittingEmptySubsequences: false).map { "> \($0)" }
          .joined(separator: "\n")
        comment = comment.isEmpty ? "\(quoted)\n\n" : "\(comment)\n\n\(quoted)\n\n"
      },
      markReady: control && pr.isOpen && pr.isDraft ? { confirming = .ready } : nil,
      close: control && pr.isOpen ? { confirming = .close } : nil)
  }

  private func open(_ link: String) {
    guard let entity = EntityLink(string: link) else { return }
    openEntityLink?(entity)
  }

  private func verdict(_ action: PullRequestVerdict.Action, proxy: ScrollViewProxy) {
    switch action {
    case .resolveInSession:
      // Only when the host has the repo to start a session in.
      guard detail?.repoRoot?.isEmpty == false else { return }
      busy = true
      Task {
        let id = await store.resolveConflicts(repo: repo, number: number)
        busy = false
        if let id { open("argus://sessions/\(id)/agents") }
      }
    case .viewChecks: withAnimation(.snappy) { proxy.scrollTo(Self.checksAnchor, anchor: .top) }
    case .readyForReview: confirming = .ready
    case .merge: confirmingMerge = true
    case .deleteBranch: confirming = .deleteBranch
    case .reopen: confirming = .reopen
    }
  }

  func title(_ action: Confirm) -> String {
    switch action {
    case .ready: "Mark \(ref) ready for review?"
    case .reopen: "Reopen \(ref)?"
    case .deleteBranch: "Delete \(detail?.headRef ?? "the branch")?"
    case .close: "Close \(ref)?"
    }
  }

  func button(_ action: Confirm) -> String {
    switch action {
    case .ready: "Ready for Review"
    case .reopen: "Reopen"
    case .deleteBranch: "Delete Branch"
    case .close: "Close"
    }
  }

  func message(_ action: Confirm) -> String {
    switch action {
    case .ready: "Reviewers are notified on \(hostName)."
    case .reopen: "It opens again on \(hostName)."
    case .deleteBranch: "The branch is deleted on \(hostName). It can be restored there."
    case .close: "It can be reopened on \(hostName). The branch is kept."
    }
  }

  func perform(_ action: Confirm) {
    busy = true
    Task {
      switch action {
      case .ready: _ = await store.markReady(repo: repo, number: number)
      case .reopen: _ = await store.reopen(repo: repo, number: number)
      case .deleteBranch: _ = await store.deleteBranch(repo: repo, number: number)
      case .close: _ = await store.close(repo: repo, number: number)
      }
      await store.loadDetail(repo: repo, number: number)
      busy = false
    }
  }
}
