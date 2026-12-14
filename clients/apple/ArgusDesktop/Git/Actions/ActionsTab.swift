import ArgusCore
import GroveKit
import GroveUIKit
import SwiftUI

/// The git panel's Actions tab: GroveUIKit's `GitCIView` over the host's CI commands.
/// `workflowFile` set: the `actions/workflow-file` route, one workflow's definition.
struct ActionsTab: View {
  let workspace: GitWorkspace
  let session: RemoteSession
  var run: Int? = nil
  var job: Int? = nil
  var workflowFile: (path: String, ref: String)? = nil

  var body: some View {
    if let workflowFile {
      ActionsWorkflowFile(workspace: workspace, path: workflowFile.path, ref: workflowFile.ref)
    } else {
      ActionsCIView(workspace: workspace, session: session, run: run, job: job)
        .id(workspace.sessionId)
    }
  }
}

/// Keeps the route and Grove's selection in step: the route picks the run and job
/// (deep links, back/forward), the user's picks move the route.
private struct ActionsCIView: View {
  @Environment(DesktopModel.self) private var model
  let workspace: GitWorkspace
  let session: RemoteSession
  let run: Int?
  let job: Int?
  @State private var viewModel: CIViewModel

  init(workspace: GitWorkspace, session: RemoteSession, run: Int?, job: Int?) {
    self.workspace = workspace
    self.session = session
    self.run = run
    self.job = job
    _viewModel = State(initialValue: CIViewModel(repository: workspace.repository, refs: workspace.refs))
  }

  var body: some View {
    GitCIView(viewModel: viewModel, host: host)
      .task {
        bindSelection()
        await viewModel.refresh()
        await follow(run: run, job: job)
        await viewModel.pollWhileVisible()
      }
      .onChange(of: RouteSelection(run: run, job: job)) { _, next in
        Task { await follow(run: next.run, job: next.job) }
      }
  }

  private var host: GitCIHost {
    var host = GitCIHost()
    host.openWorkflowFile = { [model, session] path, ref in
      model.navigate(.sessionGit(id: session.id, view: .actionsWorkflowFile(path: path, ref: ref)))
    }
    return host
  }

  /// Only what the user did becomes a step in history; the tab's own picks and the route's don't.
  private func bindSelection() {
    let navigate = { [model, session] (run: Int, job: Int?) in
      model.navigate(.sessionGit(id: session.id, view: .actions(run: run, job: job)))
    }
    viewModel.onSelectRun = { run, source in
      guard source == .user || source == .dispatched else { return }
      navigate(run.id, nil)
    }
    viewModel.detail.onSelectJob = { [viewModel] job, source in
      guard source == .user, let run = viewModel.selectedRunID else { return }
      navigate(run, job?.id)
    }
  }

  private func follow(run: Int?, job: Int?) async {
    guard let run else { return }
    if viewModel.selectedRunID != run { await viewModel.reveal(runID: run) }
    guard viewModel.detail.selectedJobID != job else { return }
    if let job, let match = viewModel.detail.jobs.first(where: { $0.id == job }) {
      await viewModel.detail.selectJob(match, source: .revealed)
    } else if job == nil {
      await viewModel.detail.showSummary(source: .revealed)
    }
  }
}

/// A workflow's definition at a branch, tag or commit: the `actions/workflow-file` route.
private struct ActionsWorkflowFile: View {
  let workspace: GitWorkspace
  let path: String
  let ref: String
  @State private var detail: CIRunDetailViewModel

  init(workspace: GitWorkspace, path: String, ref: String) {
    self.workspace = workspace
    self.path = path
    self.ref = ref
    _detail = State(initialValue: CIRunDetailViewModel(repository: workspace.repository))
  }

  var body: some View {
    Group {
      if let file = detail.workflowFile {
        GitCIWorkflowFileView(file: file) { Task { await detail.showWorkflowFile(path: path, ref: ref) } }
      } else {
        Color.clear
      }
    }
    .task(id: "\(path)@\(ref)") { await detail.showWorkflowFile(path: path, ref: ref) }
  }
}

private struct RouteSelection: Equatable {
  let run: Int?
  let job: Int?
}
