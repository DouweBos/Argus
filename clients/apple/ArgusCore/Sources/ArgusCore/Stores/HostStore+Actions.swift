import ArgusKit
import Foundation

/// A session's GitHub Actions, through the gateway. Reads are monitor and throw, so a
/// screen can say why there are none (no `gh`, no GitHub remote); rerun and cancel need control.
extension HostStore {
  private typealias Actions = ArgusProtocol.Methods

  public struct CiRunPage: Sendable {
    public let runs: [ArgusProtocol.CiRun]
    /// Matching runs on GitHub, across every page.
    public let totalCount: Int
  }

  public func actionsWorkflows(sessionId: String) async throws -> [ArgusProtocol.CiWorkflow] {
    try await actionsBackend().request(Actions.ActionsWorkflows.self, .init(sessionId: sessionId)).workflows
  }

  public func actionsRuns(sessionId: String, query: ArgusProtocol.CiRunQuery) async throws -> CiRunPage {
    let page = try await actionsBackend().request(Actions.ActionsRuns.self, .init(sessionId: sessionId, query: query))
    return CiRunPage(runs: page.runs, totalCount: Int(page.totalCount))
  }

  public func actionsRun(sessionId: String, runId: Int) async throws -> ArgusProtocol.CiRun {
    try await actionsBackend().request(Actions.ActionsRun.self, .init(sessionId: sessionId, runId: runId)).run
  }

  public func actionsJobs(sessionId: String, runId: Int) async throws -> [ArgusProtocol.CiJob] {
    try await actionsBackend().request(Actions.ActionsJobs.self, .init(sessionId: sessionId, runId: runId)).jobs
  }

  public func actionsAnnotations(sessionId: String, jobId: Int) async throws -> [ArgusProtocol.CiAnnotation] {
    try await actionsBackend().request(Actions.ActionsAnnotations.self, .init(sessionId: sessionId, jobId: jobId))
      .annotations
  }

  public func actionsJobLog(sessionId: String, jobId: Int) async throws -> ArgusProtocol.CiJobLog {
    try await actionsBackend().request(Actions.ActionsJobLog.self, .init(sessionId: sessionId, jobId: jobId)).log
  }

  public func actionsArtifacts(sessionId: String, runId: Int) async throws -> [ArgusProtocol.CiArtifact] {
    try await actionsBackend().request(Actions.ActionsArtifacts.self, .init(sessionId: sessionId, runId: runId))
      .artifacts
  }

  public func actionsWorkflowFile(sessionId: String, path: String, ref: String) async throws -> String {
    try await actionsBackend().request(
      Actions.ActionsWorkflowFile.self, .init(sessionId: sessionId, path: path, ref: ref)
    ).text
  }

  /// An artifact's zip, small enough for a phone; the host refuses an expired or too large one in words to show.
  public func actionsArtifactDownload(sessionId: String, artifactId: Int) async throws -> ArgusProtocol.CiArtifactFile {
    try await actionsBackend().request(
      Actions.ActionsArtifactDownload.self, .init(sessionId: sessionId, artifactId: artifactId)
    ).file
  }

  /// Whether a workflow can be started by hand at `ref`, and the inputs it asks for.
  public func actionsDispatchForm(sessionId: String, path: String, ref: String) async throws
    -> ArgusProtocol.CiDispatchForm
  {
    try await actionsBackend().request(
      Actions.ActionsDispatchForm.self, .init(sessionId: sessionId, path: path, ref: ref)
    ).form
  }

  /// A run's live chat card, by repository or the transcript's session; `unavailable` says why it has no run.
  public func ciRunCard(
    repo: String?, runId: Int, sessionId: String?, source: ArgusProtocol.CiCardSource
  ) async throws -> ArgusProtocol.CiRunCard {
    try await actionsBackend().request(
      Actions.ActionsRunCard.self, .init(repo: repo, runId: runId, sessionId: sessionId, source: source)
    ).card
  }

  /// A pull request's checks as card rows; without a number, the session branch's pull request.
  public func ciChecksCard(
    repo: String?, number: Int?, sessionId: String?, source: ArgusProtocol.CiCardSource
  ) async throws -> ArgusProtocol.CiChecksCard {
    try await actionsBackend().request(
      Actions.ActionsChecksCard.self, .init(repo: repo, number: number, sessionId: sessionId, source: source)
    ).card
  }

  /// Where a run link opens: the host names the session whose Actions route has it, else GitHub.
  public func ciRunTarget(repo: String?, sessionId: String?, runId: Int) async -> CiRunTarget {
    let card = try? await ciRunCard(repo: repo, runId: runId, sessionId: sessionId, source: .message)
    return CiRunTarget(
      sessionId: card?.sessionId, repo: card?.repo ?? repo, runId: runId,
      url: card?.run?.url)
  }

  /// The host counts reruns, cancels and dispatches itself, so nothing is tracked here.
  @discardableResult
  public func rerunActionsRun(sessionId: String, runId: Int, failedOnly: Bool) async -> Bool {
    await actionsControl {
      try await $0.request(
        Actions.ActionsRerun.self, .init(sessionId: sessionId, runId: runId, failedOnly: failedOnly)
      ).accepted
    }
  }

  @discardableResult
  public func cancelActionsRun(sessionId: String, runId: Int) async -> Bool {
    await actionsControl {
      try await $0.request(Actions.ActionsCancel.self, .init(sessionId: sessionId, runId: runId)).accepted
    }
  }

  @discardableResult
  public func dispatchActionsWorkflow(
    sessionId: String, workflowId: Int, ref: String, inputs: [String: String] = [:]
  ) async -> Bool {
    await actionsControl {
      try await $0.request(
        Actions.ActionsDispatch.self,
        .init(sessionId: sessionId, workflowId: workflowId, ref: ref, inputs: inputs.isEmpty ? nil : inputs)
      ).accepted
    }
  }

  private func actionsBackend() throws -> any HostBackend {
    guard let backend else { throw CancellationError() }
    return backend
  }

  private func actionsControl(_ work: (any HostBackend) async throws -> Bool) async -> Bool {
    guard let backend else { return false }
    do {
      return try await work(backend)
    } catch {
      report(error, scope: "git:actions")
      return false
    }
  }
}
