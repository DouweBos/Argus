import ArgusCore
import ArgusUI
import GroveKit
import GroveUIKit
import SwiftUI

/// What opening a check does: an Actions job's run moves the route onto the Checks tab, anything else
/// (or a run in a repository that's no project here) opens in the browser.
@MainActor
struct PullRequestCheckOpener {
  let desktop: DesktopModel
  let store: HostStore
  let repo: String
  let number: Int

  func callAsFunction(
    _ row: ArgusProtocol.CiCardRow, card: ArgusProtocol.CiChecksCard?, surface: PullRequestChecks.Surface
  ) {
    switch PullRequestChecks.target(row) {
    case .run(let run, let job)? where card?.sessionId != nil:
      MacTelemetry.capture(.pullRequestChecksUsed(action: .openRun, surface: surface))
      let next = ArgusRoute.pullRequest(repo: repo, number: number, tab: .checks, run: run, job: job)
      if next != desktop.route { desktop.navigate(next) }
    case .run(let run, let job)?:
      guard let url = CiCards.githubURL(repo: card?.repo ?? repo, runId: run, jobId: job) else { return }
      MacTelemetry.capture(.pullRequestChecksUsed(action: .openDetails, surface: surface))
      PullRequestLinks.open(url.absoluteString, store: store)
    case .web(let url)?:
      MacTelemetry.capture(.pullRequestChecksUsed(action: .openDetails, surface: surface))
      PullRequestLinks.open(url.absoluteString, store: store)
    case nil:
      break
    }
  }
}

/// The Checks tab: the grouped checks on the leading side, the picked check's run on the trailing side
/// in Grove's run view, as a session's Actions tab shows it.
struct PullRequestChecksTab: View {
  @Environment(DesktopModel.self) private var desktop
  @Environment(HostStore.self) private var store
  let detail: ArgusProtocol.PullRequestDetail
  let repo: String
  let number: Int
  /// The route's `run` and `job`.
  let run: Int?
  let job: Int?

  var body: some View {
    PullRequestLiveChecks(repo: repo, number: number, checks: detail.checks) { rows, card, now in
      if rows.isEmpty {
        GitEmptyState(systemImage: "checkmark.seal", title: "No checks", subtitle: "No CI reported on this pull request.")
      } else {
        HStack(spacing: 12) {
          ScrollView {
            PullRequestCheckList(
              rows: rows, required: PullRequestChecks.requiredNames(detail.checks), selection: selection(rows),
              now: now
            ) { open($0, card) }
            .padding(.bottom, 8)
          }
          .frame(width: 400)
          .frame(maxHeight: .infinity, alignment: .top)
          .gitPanel()
          runPane(card)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
    }
  }

  @ViewBuilder
  private func runPane(_ card: ArgusProtocol.CiChecksCard?) -> some View {
    if let run {
      if let preset = PullRequestRunPane.galleryModel {
        GitCIRunView(viewModel: preset)
      } else if let sessionId = card?.sessionId, let session = store.session(id: sessionId) {
        PullRequestRunPane(session: session, repo: repo, number: number, run: run, job: job)
          .id(sessionId)
      } else if card == nil {
        ProgressView().controlSize(.small).frame(maxWidth: .infinity, maxHeight: .infinity).gitPanel()
      } else {
        GitEmptyState(
          systemImage: "play.circle", title: "This run opens on GitHub",
          subtitle: "No project on this computer has \(repo).", actionTitle: "Open on GitHub"
        ) {
          if let url = CiCards.githubURL(repo: repo, runId: run, jobId: job) {
            PullRequestLinks.open(url.absoluteString, store: store)
          }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .gitPanel()
      }
    } else {
      GitEmptyState(systemImage: "play.circle", title: "Pick a check to see its run")
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .gitPanel()
    }
  }

  /// The row the route's run and job name.
  private func selection(_ rows: [ArgusProtocol.CiCardRow]) -> String? {
    guard let run else { return nil }
    let inRun = rows.filter { $0.runId.map { Int($0) } == run }
    return (inRun.first { $0.jobId.map { Int($0) } == job } ?? inRun.first)?.id
  }

  private func open(_ row: ArgusProtocol.CiCardRow, _ card: ArgusProtocol.CiChecksCard?) {
    PullRequestCheckOpener(desktop: desktop, store: store, repo: repo, number: number)(
      row, card: card, surface: .checksTab)
  }
}

/// One run in Grove's run view, through the project's session repository; the route picks the run and
/// job, and picking a job moves the route.
struct PullRequestRunPane: View {
  /// The gallery's run, on Grove's fixtures, as no session repository is open there.
  @MainActor static var galleryModel: CIViewModel?

  @Environment(DesktopModel.self) private var desktop
  let session: RemoteSession
  let repo: String
  let number: Int
  let run: Int
  let job: Int?
  @State private var viewModel: CIViewModel?

  var body: some View {
    Group {
      if let viewModel {
        GitCIRunView(viewModel: viewModel)
          .task {
            await follow(viewModel, run: run, job: job)
            await viewModel.pollWhileVisible()
          }
          .onChange(of: [run, job ?? 0]) { _, _ in Task { await follow(viewModel, run: run, job: job) } }
      } else {
        ProgressView().controlSize(.small).frame(maxWidth: .infinity, maxHeight: .infinity).gitPanel()
      }
    }
    .task(id: session.id) {
      guard viewModel == nil, let workspace = await desktop.git.ready(session) else { return }
      let model = CIViewModel(repository: workspace.repository, refs: workspace.refs)
      model.detail.onSelectJob = { [desktop, repo, number] picked, source in
        guard source == .user, let run = model.selectedRunID else { return }
        let next = ArgusRoute.pullRequest(repo: repo, number: number, tab: .checks, run: run, job: picked?.id)
        if next != desktop.route { desktop.navigate(next) }
      }
      viewModel = model
    }
  }

  private func follow(_ viewModel: CIViewModel, run: Int, job: Int?) async {
    if viewModel.selectedRunID != run { await viewModel.reveal(runID: run) }
    guard viewModel.detail.selectedJobID != job else { return }
    if let job, let match = viewModel.detail.jobs.first(where: { $0.id == job }) {
      await viewModel.detail.selectJob(match, source: .revealed)
    } else if job == nil {
      await viewModel.detail.showSummary(source: .revealed)
    }
  }
}
