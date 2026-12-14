import ArgusUI
import SwiftUI

/// The session repository's GitHub Actions runs, newest first, as the Mac's
/// `/git/actions`: filter by status, branch and workflow, tap a run for its jobs.
struct ActionsView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(\.stackPush) private var stackPush

  let sessionId: String
  let label: String

  @State private var runs: [ArgusProtocol.CiRun] = []
  @State private var total = 0
  @State private var workflows: [ArgusProtocol.CiWorkflow] = []
  @State private var loaded = false
  @State private var error: String?
  @State private var pages = 1
  @State private var loadingMore = false
  @State private var opened = false
  @State private var status = ""
  @State private var branch = ""
  @State private var workflowId = 0
  @State private var dispatching = false

  private static let pageSize = 30

  var body: some View {
    List {
      if !runs.isEmpty {
        if let error {
          Banner(text: error, tone: .danger).listRowBackground(Color.clear)
        }
        Section("Runs · \(total)") {
          ForEach(runs, id: \.id) { run in
            open(.actionsRun(sessionId: sessionId, runId: Int(run.id), label: "\(run.workflowName) #\(Int(run.number))")) {
              CiRunRow(run: run)
            }
          }
          if runs.count < total {
            Button {
              Task { await loadMore() }
            } label: {
              HStack {
                Spacer()
                if loadingMore { ProgressView() } else { Text("Show more runs") }
                Spacer()
              }
            }
            .disabled(loadingMore)
          }
        }
      }
    }
    .loadPhase(
      LoadPhase(loaded: loaded, error: error, isEmpty: runs.isEmpty),
      loading: "Reading workflow runs", failedTitle: "GitHub Actions aren't available",
      retry: { await refresh() }
    ) {
      EmptyState(
        icon: Icon.play, title: "No workflow runs",
        body: isFiltered ? "No runs match these filters." : "This repository hasn't run any GitHub Actions yet.")
    }
    // Above the list, so an empty filtered result can still be unfiltered.
    .safeAreaInset(edge: .top, spacing: 0) {
      if !runs.isEmpty || !workflows.isEmpty || isFiltered { filters }
    }
    .navigationTitle("Actions · \(label)")
    .navigationBarTitleDisplayMode(.inline)
    .screenBar {
      HStack(spacing: 12) {
        if let workflow = workflows.first(where: { Int($0.id) == workflowId }) {
          Button {
            (stackPush ?? router.push)(
              .workflowFile(sessionId: sessionId, path: workflow.path, ref: fileRef, label: workflow.name))
          } label: {
            Label("Workflow file", systemImage: Icon.file)
          }
        }
        if host.hasControl && !workflows.isEmpty {
          Button { dispatching = true } label: { Label("Run workflow", systemImage: Icon.play) }
        }
      }
    }
    .sheet(isPresented: $dispatching) {
      ActionsDispatchSheet(sessionId: sessionId, branch: ownBranch ?? "main", workflows: workflows) {
        Task { await followDispatch() }
      }
    }
    .task(id: "\(status)|\(branch)|\(workflowId)") {
      pages = 1
      await refresh()
    }
    .refreshable { await refresh() }
    .liveRefresh(enabled: host.connection == .ready && runs.contains { $0.status.isActive }, every: .seconds(5)) {
      await refresh()
    }
  }

  /// A row into the stack: the side panel's own, else the router's.
  @ViewBuilder
  private func open(_ route: Route, @ViewBuilder label: () -> some View) -> some View {
    if let stackPush {
      Button { stackPush(route) } label: { label().contentShape(Rectangle()) }
        .buttonStyle(.plain)
    } else {
      NavigationLink(value: route, label: label)
    }
  }

  private var filters: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 6) {
        MenuChip(
          "Status", selection: $status,
          options: [.init(value: "", label: "Any status")]
            + ArgusProtocol.CiStatus.filterable.map { .init(value: $0.rawValue, label: $0.title) },
          icon: Icon.filter, tone: status.isEmpty ? nil : .accent)
        MenuChip(
          "Branch", selection: $branch,
          options: [.init(value: "", label: "Any branch")] + branches.map { .init(value: $0, label: $0) },
          icon: Icon.branch, tone: branch.isEmpty ? nil : .accent, mono: !branch.isEmpty)
        if !workflows.isEmpty {
          MenuChip(
            "Workflow", selection: $workflowId,
            options: [.init(value: 0, label: "Any workflow")]
              + workflows.map { .init(value: Int($0.id), label: $0.name, disabled: !$0.enabled) },
            icon: Icon.automations, tone: workflowId == 0 ? nil : .accent)
        }
      }
    }
    .contentMargins(.horizontal, theme.space, for: .scrollContent)
    .padding(.vertical, 8)
    .background(.bar)
  }

  private var ownBranch: String? { host.session(id: sessionId)?.branch }

  /// The filtered branch, else the session's, else the newest run's commit.
  private var fileRef: String { branch.isEmpty ? ownBranch ?? runs.first?.headSha ?? "HEAD" : branch }

  /// GitHub queues a dispatched run a moment later and doesn't say which it is, so look a few times.
  private func followDispatch() async {
    for delay in [1, 4, 8] {
      try? await Task.sleep(for: .seconds(delay))
      await refresh()
    }
  }

  /// The session's branch first, then every branch the runs mention.
  private var branches: [String] {
    var names: [String] = []
    if let own = ownBranch { names.append(own) }
    for name in runs.compactMap(\.branch) + [branch] where !name.isEmpty && !names.contains(name) {
      names.append(name)
    }
    return names
  }

  private var isFiltered: Bool { !status.isEmpty || !branch.isEmpty || workflowId != 0 }

  private var query: ArgusProtocol.CiRunQuery {
    ArgusProtocol.CiRunQuery(
      workflowId: workflowId == 0 ? nil : workflowId, branch: branch.isEmpty ? nil : branch,
      status: status.isEmpty ? nil : ArgusProtocol.CiStatus(rawValue: status), limit: Self.pageSize, page: 1)
  }

  /// Every page shown so far in one read, so a poll keeps "Show more" where it was.
  private func refresh() async {
    var all = query
    all.limit = min(Self.pageSize * pages, 100)
    do {
      async let page = host.actionsRuns(sessionId: sessionId, query: all)
      if workflows.isEmpty { workflows = (try? await host.actionsWorkflows(sessionId: sessionId)) ?? [] }
      let result = try await page
      guard !Task.isCancelled else { return }
      if (all.limit ?? 0) < Self.pageSize * pages {
        // Past GitHub's 100 a read, the pages beyond stay as they were.
        let fresh = Set(result.runs.map(\.id))
        runs = result.runs + runs.dropFirst(result.runs.count).filter { !fresh.contains($0.id) }
      } else {
        runs = result.runs
      }
      total = result.totalCount
      error = nil
    } catch {
      guard !Task.isCancelled, !HostStore.isCancellation(error) else { return }
      self.error = HostStore.describe(error)
    }
    loaded = true
    if !opened {
      opened = true
      Telemetry.capture(.actionsOpened(available: error == nil))
    }
  }

  private func loadMore() async {
    loadingMore = true
    var next = query
    next.page = pages + 1
    do {
      let result = try await host.actionsRuns(sessionId: sessionId, query: next)
      let known = Set(runs.map(\.id))
      runs += result.runs.filter { !known.contains($0.id) }
      total = result.totalCount
      pages += 1
    } catch {
      self.error = HostStore.describe(error)
    }
    loadingMore = false
  }
}
