import ArgusCore
import ArgusUI
import GroveKit
import GroveUIKit
import SwiftUI

/// One pull request: what it is, its conversation, commits, checks and files,
/// and commenting, merging and closing it — Electron's `PullRequestDetailScreen`.
struct PullRequestDetailScreen: View {
  @Environment(DesktopModel.self) private var desktop
  @Environment(HostStore.self) private var store
  let repo: String
  let number: Int
  /// In a side panel tab: the actions sit in the view, not the window's toolbar or title.
  var embedded = false
  /// The gallery opens a tab other than the Overview.
  var initialTab: PullRequestDetailTab = .overview
  /// On `/pull-requests/…/guide`: the Guide tab is the route's, so back and deep links reach it.
  var showsGuide = false
  /// `?tab=`: Checks, Commits or Files; nil keeps `initialTab`.
  var routeTab: PullRequestTab? = nil
  /// `?tab=checks&run=&job=`: the check's run open on the Checks tab.
  var routeRun: (run: Int, job: Int?)? = nil
  /// The gallery opens the merge box's checks.
  var checksUnfolded = false
  /// The gallery opens the description's editor.
  var editingDescription = false
  @State private var model: PullRequestDetailModel?

  var body: some View {
    Group {
      if let model {
        PullRequestDetailContent(
          model: model, embedded: embedded, showsGuide: showsGuide, routeTab: routeTab, routeRun: routeRun,
          editingDescription: editingDescription, checksUnfolded: checksUnfolded,
          tab: routeTab.map(PullRequestDetailTab.init) ?? initialTab)
      } else {
        ProgressView().controlSize(.small).frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .modifier(PullRequestLoadingTitle(repo: repo, number: number, embedded: embedded))
    .task(id: "\(repo)#\(number)") {
      let model = PullRequestDetailModel(repo: repo, number: number, store: store, pullRequests: desktop.pullRequests)
      self.model = model
      await model.load()
    }
  }
}

private struct PullRequestDetailContent: View {
  @Environment(DesktopModel.self) private var desktop
  @Environment(HostStore.self) private var store
  let model: PullRequestDetailModel
  let embedded: Bool
  let showsGuide: Bool
  let routeTab: PullRequestTab?
  let routeRun: (run: Int, job: Int?)?
  let editingDescription: Bool
  let checksUnfolded: Bool
  @State var tab: PullRequestDetailTab
  @State private var merging = false
  @State private var bypassing = false
  @State private var confirmingClose = false

  /// "Close pull request #123?", with the number as written rather than locale-grouped.
  private var closeTitle: Text {
    let url = model.detail?.url
    return Text(verbatim: "Close \(PullRequestLabels.noun(url).lowercased()) \(PullRequestLabels.ref(number: model.number, url: url))?")
  }

  /// The route decides the Guide tab; the rest are this view's own.
  private var shown: PullRequestDetailTab { showsGuide ? .guide : tab == .guide && !embedded ? .overview : tab }

  var body: some View {
    Group {
      if let detail = model.detail {
        VStack(spacing: 0) {
          if let error = model.actionError ?? model.viewed.error {
            GitErrorBanner(message: error) {
              model.actionError = nil
              model.viewed.error = nil
            }
          }
          PullRequestHeader(detail: detail)
          if embedded {
            HStack(spacing: 8) { actions(detail) }
              .controlSize(.small)
              .frame(maxWidth: .infinity, alignment: .leading)
              .padding(.horizontal, 16)
              .padding(.top, 8)
          }
          tabs(detail)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
          tabContent(detail)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .gitPanel()
            .gitPanelPadding()
        }
        .modifier(PullRequestWindowChrome(detail: detail, embedded: embedded) { actions(detail) })
      } else if let error = model.loadError {
        VStack(spacing: 0) {
          GitEmptyState(
            systemImage: "exclamationmark.triangle", title: "Couldn't load pull request",
            subtitle: PullRequestLabels.explain(error), actionTitle: "Try Again"
          ) { Task { await model.load() } }
          .fixedSize(horizontal: false, vertical: true)
          Button("Back to Pull Requests") { desktop.navigate(.pullRequests) }
            .buttonStyle(.argusBorderless)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        ProgressView("Loading pull request").controlSize(.small).frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .argusSheet(isPresented: $merging) {
      if let detail = model.detail {
        MergePullRequestSheet(detail: detail, bypass: bypassing) { strategy in
          let bypass = bypassing
          Task { await model.merge(strategy, bypass: bypass) }
        }
      }
    }
    .confirmationDialog(closeTitle, isPresented: $confirmingClose) {
      Button("Close \(PullRequestLabels.noun(model.detail?.url).capitalized)", role: .destructive) { Task { await model.close() } }
    } message: {
      Text("It can be reopened on \(PullRequestLabels.host(model.detail?.url)). The branch is kept.")
    }
    .liveRefresh(enabled: store.connection == .ready, every: .seconds(60)) { await model.load() }
    // Back, forward and `?tab=` links move the tab.
    .onChange(of: routeTab) { _, next in
      if !showsGuide, !embedded { tab = next.map(PullRequestDetailTab.init) ?? .overview }
    }
  }

  private func tabs(_ detail: ArgusProtocol.PullRequestDetail) -> some View {
    let passed = detail.checks.filter { PullRequestCheckTone($0) == .success }.count
    let failing = detail.checks.contains { PullRequestCheckTone($0) == .danger }
    let tabs = [
      GitPillTab(id: PullRequestDetailTab.overview, title: "Overview", symbol: "text.alignleft",
                 badge: detail.comments.count),
      GitPillTab(id: .guide, title: "Guide", symbol: Icon.guide),
      GitPillTab(id: .commits, title: "Commits", symbol: "smallcircle.filled.circle", badge: Int(detail.commits)),
      GitPillTab(id: .checks, title: detail.checks.isEmpty ? "Checks" : "Checks \(passed)/\(detail.checks.count)",
                 symbol: "checkmark.seal", indicator: failing),
      GitPillTab(id: .files, title: "Files", symbol: "doc.on.doc", badge: Int(detail.changedFiles)),
    ]
    return GitPillTabBar(tabs: tabs, selection: shown, compact: true) { select($0) }
      .fixedSize()
      .padding(.vertical, 8)
  }

  @ViewBuilder
  private func tabContent(_ detail: ArgusProtocol.PullRequestDetail) -> some View {
    switch shown {
    case .overview:
      PullRequestOverviewTab(
        detail: detail, model: model, openChecks: { select(.checks) }, merge: { bypass in
          bypassing = bypass
          merging = true
        },
        close: { confirmingClose = true }, startsEditing: editingDescription, checksUnfolded: checksUnfolded)
    case .guide:
      ReviewGuideScreen(
        target: .pullRequest(repo: model.repo, number: model.number, headSha: detail.commitList.last?.oid))
    case .commits:
      PullRequestCommits(commits: detail.commitList) { model.openOnGitHub($0) }
    case .checks:
      PullRequestChecksTab(
        detail: detail, repo: model.repo, number: model.number, run: embedded ? nil : routeRun?.run,
        job: embedded ? nil : routeRun?.job)
    case .files:
      FileDiffsView(
        files: model.files, isLoading: !model.diffLoaded,
        fileMenu: { _ in
          AnyView(
            Button("View on \(PullRequestLabels.host(detail.url))") {
              model.openOnGitHub(PullRequestLabels.isGitLab(detail.url) ? "\(detail.url)/diffs" : "\(detail.url)/files")
            })
        },
        viewed: model.viewed)
      .overlay {
        if model.diffLoaded, let error = model.diffError {
          GitEmptyState(systemImage: "exclamationmark.triangle", title: "Couldn't load diff", subtitle: error)
            .background(.background)
        } else if model.diffLoaded, model.files.isEmpty {
          GitEmptyState(systemImage: "doc.text", title: "No textual diff").background(.background)
        }
      }
      .task { await model.loadDiffIfNeeded() }
    }
  }

  /// A side panel has no route of its own to put the guide on, so there it's a plain tab.
  private func select(_ item: PullRequestDetailTab) {
    tab = item
    guard !embedded else { return }
    let next: ArgusRoute =
      item == .guide
      ? .pullRequestGuide(repo: model.repo, number: model.number)
      : .pullRequest(repo: model.repo, number: model.number, tab: item.routeTab)
    if next != desktop.route { desktop.navigate(next) }
  }

  @ViewBuilder
  private func actions(_ detail: ArgusProtocol.PullRequestDetail) -> some View {
    Group {
      if let busy = model.busy {
        ProgressView().controlSize(.small).help(busy)
      }
      Button { model.openOnGitHub() } label: { Label(PullRequestLabels.openOn(detail.url), systemImage: "safari") }
        .help(PullRequestLabels.openOn(detail.url))
      if detail.state == "OPEN" {
        Button("Close") { confirmingClose = true }.disabled(model.busy != nil)
        Button("Merge") {
          bypassing = false
          merging = true
        }
          .disabled(model.busy != nil || detail.isDraft || detail.mergeable == "CONFLICTING")
          .help(detail.isDraft ? "Drafts can't be merged" : detail.mergeable == "CONFLICTING" ? "This branch conflicts with its base" : "Merge on \(PullRequestLabels.host(detail.url))")
      }
    }
  }
}

enum PullRequestDetailTab: Hashable {
  case overview, guide, commits, checks, files

  init(_ tab: PullRequestTab) {
    switch tab {
    case .checks: self = .checks
    case .commits: self = .commits
    case .files: self = .files
    }
  }

  /// The route's `?tab=`; the Overview and the Guide have none.
  var routeTab: PullRequestTab? {
    switch self {
    case .checks: .checks
    case .commits: .commits
    case .files: .files
    case .overview, .guide: nil
    }
  }
}

/// "repo #123" in the window's title, unless it's in a panel; the title itself shows only in the header.
private struct PullRequestLoadingTitle: ViewModifier {
  let repo: String
  let number: Int
  let embedded: Bool

  func body(content: Content) -> some View {
    if embedded { content } else { content.navigationTitle(PullRequestLabels.windowTitle(repo: repo, number: number, url: nil)) }
  }
}

/// The window's title and toolbar, for a pull request shown as a screen of its own.
private struct PullRequestWindowChrome<Actions: View>: ViewModifier {
  let detail: ArgusProtocol.PullRequestDetail
  let embedded: Bool
  @ViewBuilder let actions: () -> Actions

  func body(content: Content) -> some View {
    if embedded {
      content
    } else {
      content
        .navigationTitle(
          PullRequestLabels.windowTitle(repo: detail.repoNameWithOwner, number: Int(detail.number), url: detail.url))
        .toolbar { ToolbarItemGroup { actions() } }
    }
  }
}

/// State and title, then one meta line: who, where, when, and the size of it.
private struct PullRequestHeader: View {
  @Environment(\.theme) private var theme
  let detail: ArgusProtocol.PullRequestDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        GitToneBadge(label: state.label, tone: state.tone, symbol: state.symbol)
        Text(detail.title).font(.scaled(.title3).weight(.semibold)).textSelection(.enabled)
      }
      HStack(spacing: 6) {
        let author = PullRequestOverview(detail).author
        PersonAvatar(author, size: 16)
        Text(author?.login ?? "Someone").fontWeight(.semibold)
        branch(detail.headRefName)
        Image(systemName: "arrow.right").foregroundStyle(.secondary).font(.scaled(.caption))
        branch(detail.baseRefName)
        Text("· opened \(PullRequestLabels.relative(detail.createdAt)) ·").foregroundStyle(.secondary)
        ChangeCounts(additions: Int(detail.additions), deletions: Int(detail.deletions))
        PullRequestSizeBar(additions: Int(detail.additions), deletions: Int(detail.deletions))
      }
      .font(.scaled(size: 12))
      .lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 16)
    .padding(.top, 12)
  }

  private func branch(_ name: String) -> some View {
    GitBranchLabel(name: name, kind: .remoteBranch, maxNameWidth: 220).help(name)
  }

  private var state: (label: String, tone: Tone, symbol: String) {
    if detail.merged { return ("Merged", .prMerged, "arrow.triangle.merge") }
    if detail.state == "CLOSED" { return ("Closed", .prClosed, "xmark.circle.fill") }
    return detail.isDraft ? ("Draft", .prDraft, "pencil") : ("Open", .prOpen, "arrow.triangle.pull")
  }
}

/// Strategy and confirmation, in one step.
private struct MergePullRequestSheet: View {
  @Environment(\.dismiss) private var dismiss
  let detail: ArgusProtocol.PullRequestDetail
  /// Merge past branch protection: worded as a bypass, without the checks warning.
  var bypass = false
  let merge: (RemoteMergeStrategy) -> Void
  @AppStorage(RemoteMergeStrategy.preferenceKey) private var strategy: RemoteMergeStrategy = .squash

  var body: some View {
    Form {
      Picker("Strategy", selection: $strategy) {
        ForEach(RemoteMergeStrategy.allCases, id: \.self) { Text($0.label).tag($0) }
      }
      .pickerStyle(.radioGroup)
      if !bypass, !detail.checks.isEmpty, detail.checks.contains(where: { PullRequestCheckTone($0) != .success }) {
        Label("Not every check has passed.", systemImage: "exclamationmark.triangle").foregroundStyle(.secondary)
      }
    }
    .formStyle(.grouped)
    .safeAreaInset(edge: .top) {
      VStack(alignment: .leading, spacing: 4) {
        Text("\(bypass ? "Bypass rules and merge" : "Merge") \(PullRequestLabels.ref(number: Int(detail.number), url: detail.url))?")
          .font(.scaled(.headline))
        if bypass {
          Text("Required checks and reviews are skipped on \(PullRequestLabels.host(detail.url)).")
            .foregroundStyle(.secondary)
        }
        Text("\(detail.headRefName) into \(detail.baseRefName) on \(PullRequestLabels.host(detail.url)). This can't be undone from here.")
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding([.top, .horizontal], 20)
    }
    .frame(width: 440)
    .toolbar {
      ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
      ToolbarItem(placement: .confirmationAction) {
        Button(bypass ? "Bypass and merge" : "Merge", role: bypass ? .destructive : nil) {
          merge(strategy)
          dismiss()
        }
      }
    }
  }
}
