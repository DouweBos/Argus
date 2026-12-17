import ArgusCore
import ArgusUI
import SwiftUI

/// One pull request: the Overview (merge box, description, Details, comments), then its
/// checks and files. One column, or two on an iPad 900pt and wider. Writes need `control`.
struct PullRequestView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(PullRequestsStore.self) private var store
  @Environment(\.openEntityLink) private var openEntityLink
  @Environment(Router.self) private var router
  @Environment(\.stackPush) private var stackPush

  let repo: String
  let number: Int
  let label: String
  /// `?tab=checks`: opens scrolled to the checks.
  var tab: PullRequestTab? = nil
  /// The gallery opens the description's editor.
  var startsEditing = false
  /// The gallery opens the merge box's checks.
  var checksUnfolded = false

  @State private var comment = ""
  @State private var descriptionEdit = DescriptionEdit()
  @State private var width: CGFloat = 0
  @State private var busy = false
  @AppStorage(RemoteMergeStrategy.preferenceKey) private var strategy: RemoteMergeStrategy = .squash
  @State private var confirmingMerge = false
  @State private var bypassing = false
  @State private var confirming: Confirm?
  @State private var lastVisit: Date?
  @State private var visitPinned = false
  @State private var files: [DiffFile]?
  @State private var filesFailure: String?
  @State private var viewed: ViewedFiles?

  private var detail: RemotePullRequestDetail? { store.detailById["\(repo)#\(number)"] }

  var body: some View {
    ScrollViewReader { proxy in
      Screen(fullWidth: wide) {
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
            pr, lastVisit: lastVisit, layout: wide ? .wide : .phone, actions: actions(pr, proxy: proxy),
            canComment: host.hasControl, canReact: host.hasControl, busy: busy, draft: $comment,
            post: postComment, descriptionEditor: descriptionEditor(pr), proxy: proxy,
            checksList: AnyView(checkList(detail, surface: .mergeBox)), checksUnfolded: checksUnfolded,
            checksToggled: { Telemetry.capture(.pullRequestChecksUsed(action: $0 ? .unfold : .fold, surface: .mergeBox)) })
          if !detail.checks.isEmpty { checks(detail).id(Self.checksAnchor) }
          filesSection
        } else {
          Loading(label: "Reading the pull request")
        }
      }
      .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
      .task(id: detail == nil) {
        guard tab == .checks, detail?.checks.isEmpty == false else { return }
        // Once the sections have laid out.
        try? await Task.sleep(for: .milliseconds(150))
        proxy.scrollTo(Self.checksAnchor, anchor: .top)
      }
    }
    .navigationTitle(PullRequestLabels.windowTitle(repo: repo, number: number, url: detail?.url))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if let detail, let url = URL(string: detail.url) {
        ToolbarItem(placement: .topBarTrailing) {
          Menu {
            Button {
              Telemetry.capture(.pullRequestActed(action: .browse))
              UIApplication.shared.open(url)
            } label: {
              Label(PullRequestLabels.openOn(detail.url), systemImage: Icon.openExternal)
            }
            ShareLink(item: url)
          } label: {
            Label("More", systemImage: Icon.more)
          }
        }
      }
    }
    .confirmationDialog(
      bypassing ? "Bypass rules and merge \(ref)?" : "Merge \(ref)?", isPresented: $confirmingMerge,
      titleVisibility: .visible
    ) {
      ForEach([strategy] + RemoteMergeStrategy.allCases.filter { $0 != strategy }, id: \.self) { choice in
        Button(choice.label, role: bypassing ? .destructive : nil) {
          strategy = choice
          merge(bypass: bypassing)
        }
      }
    } message: {
      Text(
        bypassing
          ? "Required checks and reviews are skipped on \(hostName). This can't be undone from here."
          : "On \(hostName). This can't be undone from here.")
    }
    .confirmationDialog(
      "Save the description on \(hostName)?", isPresented: $descriptionEdit.confirming, titleVisibility: .visible
    ) {
      Button("Save") { saveDescription() }
    } message: {
      Text(verbatim: "It replaces the description of \(repo) \(ref), as you.")
    }
    .confirmationDialog(
      confirming.map(title) ?? "", isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }),
      titleVisibility: .visible, presenting: confirming
    ) { action in
      Button(button(action), role: action == .close || action == .deleteBranch ? .destructive : nil) { perform(action) }
    } message: { action in
      Text(message(action))
    }
    .onChange(of: detail?.body, initial: true) { _, body in
      if startsEditing, !descriptionEdit.editing, let body { descriptionEdit = DescriptionEdit(editing: true, draft: body) }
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
  /// An iPad from 900pt wide takes the Mac's two columns; Slide Over and narrow splits stay one.
  private var wide: Bool { width >= 900 }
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

  /// The Mac's Checks tab on the phone: the grouped checks, a run pushing its own screen.
  private func checks(_ detail: RemotePullRequestDetail) -> some View {
    let checks = PullRequestChecks.checks(of: detail.checks)
    return PullRequestLiveChecks(repo: repo, number: number, checks: checks) { rows, card, now in
      VStack(alignment: .leading, spacing: 6) {
        SectionHeader(title: "Checks", count: rows.count)
        PullRequestCheckList(rows: rows, required: PullRequestChecks.requiredNames(checks), now: now) { row in
          openCheck(row, card: card, surface: .checksTab)
        }
        .padding(.vertical, 4)
        .panel()
      }
    }
  }

  private func checkList(_ detail: RemotePullRequestDetail, surface: PullRequestChecks.Surface) -> some View {
    let checks = PullRequestChecks.checks(of: detail.checks)
    return PullRequestLiveChecks(repo: repo, number: number, checks: checks) { rows, card, now in
      PullRequestCheckList(rows: rows, required: PullRequestChecks.requiredNames(checks), now: now) { row in
        openCheck(row, card: card, surface: surface)
      }
    }
  }

  /// An Actions job's run pushes over the pull request; any other check, or a run in a repository that's no
  /// project on the computer, opens in the browser.
  private func openCheck(
    _ row: ArgusProtocol.CiCardRow, card: ArgusProtocol.CiChecksCard?, surface: PullRequestChecks.Surface
  ) {
    switch PullRequestChecks.target(row) {
    case .run(let run, let job)? where card?.sessionId != nil:
      Telemetry.capture(.pullRequestChecksUsed(action: .openRun, surface: surface))
      (stackPush ?? router.push)(.pullRequestRun(repo: repo, number: number, runId: run, jobId: job))
    case .run(let run, let job)?:
      guard let url = CiCards.githubURL(repo: card?.repo ?? repo, runId: run, jobId: job) else { return }
      Telemetry.capture(.pullRequestChecksUsed(action: .openDetails, surface: surface))
      UIApplication.shared.open(url)
    case .web(let url)?:
      Telemetry.capture(.pullRequestChecksUsed(action: .openDetails, surface: surface))
      UIApplication.shared.open(url)
    case nil:
      break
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
    Tone.pullRequest(merged: detail.merged, closed: detail.state == "CLOSED", draft: detail.isDraft)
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

  private func descriptionEditor(_ pr: PullRequestOverview) -> PullRequestDescriptionEditor? {
    guard pr.offersEdit(control: host.hasControl) else { return nil }
    return PullRequestDescriptionEditor(
      draft: $descriptionEdit.draft, isEditing: descriptionEdit.editing, saving: descriptionEdit.saving,
      error: descriptionEdit.error, begin: { descriptionEdit = DescriptionEdit(editing: true, draft: pr.body) },
      save: { descriptionEdit.confirming = true }, cancel: { descriptionEdit = DescriptionEdit() })
  }

  private func saveDescription() {
    descriptionEdit.saving = true
    descriptionEdit.error = nil
    Task {
      if let error = await store.editDescription(repo: repo, number: number, body: descriptionEdit.draft) {
        descriptionEdit.error = error
        descriptionEdit.saving = false
      } else {
        descriptionEdit = DescriptionEdit()
      }
    }
  }

  private func merge(bypass: Bool) {
    busy = true
    Task {
      await store.merge(repo: repo, number: number, strategy: strategy, bypass: bypass)
      busy = false
    }
  }
}

/// The description's editor: open, its draft, a save under way or failed.
private struct DescriptionEdit {
  var editing = false
  var draft = ""
  var saving = false
  var error: String?
  var confirming = false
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
      close: control && pr.isOpen ? { confirming = .close } : nil,
      bypass: control
        ? {
          bypassing = true
          confirmingMerge = true
        } : nil)
  }

  private func open(_ link: String) {
    guard let entity = EntityLink(string: link) else { return }
    if let external = entity.externalURL { return UIApplication.shared.open(external) }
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
    case .merge:
      bypassing = false
      confirmingMerge = true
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
