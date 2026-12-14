import ArgusCore
import ArgusKit
import Foundation
import GroveKit

/// GroveKit's code host for Argus: CI through the host's `ci_*` commands, which reach GitHub with `gh`.
/// Pull requests stay with Argus's own views.
@MainActor
struct ArgusRepositoryHosting: RepositoryHosting {
  let repoRoot: String
  let backend: any HostBackend
  /// The paired host a remote session lives on; nil for this Mac.
  var hostId: HostId?

  func pullRequestHost(for remotes: [RemoteInfo]) throws -> (host: any PullRequestHost, remote: String) {
    throw HostingError.noHostedRemote
  }

  func ciHost(for remotes: [RemoteInfo]) throws -> any CIHost {
    guard let kind = service(of: remotes) else { throw HostingError.noHostedRemote }
    guard kind == .github else { throw HostingError.ciUnsupported(kind) }
    return ArgusCIHost(repoRoot: repoRoot, backend: backend, hostId: hostId)
  }

  /// GitHub when any remote is, as the host picks `origin` or else the first GitHub remote.
  func service(of remotes: [RemoteInfo]) -> HostingServiceKind? {
    let kinds = remotes.compactMap { RemoteLocation.parse($0.url)?.kind }
    return kinds.contains(.github) ? .github : kinds.first
  }
}

/// One repository's GitHub Actions, as the host's `ci_*` commands answer.
nonisolated struct ArgusCIHost: CIHost {
  let repoRoot: String
  let backend: any HostBackend
  let hostId: HostId?
  var kind: HostingServiceKind { .github }

  private typealias Commands = ArgusProtocol.Commands

  func workflows() async throws -> [CIWorkflow] {
    try await send(Commands.CiListWorkflows.self, .init(repoRoot: repoRoot)).map(CIMapping.workflow)
  }

  func runs(_ query: CIRunQuery) async throws -> [CIRun] {
    try await send(Commands.CiListRuns.self, .init(repoRoot: repoRoot, query: CIMapping.query(query))).runs
      .map(CIMapping.run)
  }

  func run(id: Int) async throws -> CIRun {
    CIMapping.run(try await send(Commands.CiGetRun.self, .init(repoRoot: repoRoot, runId: id)))
  }

  func jobs(runID: Int) async throws -> [CIJob] {
    try await send(Commands.CiListJobs.self, .init(repoRoot: repoRoot, runId: runID)).map(CIMapping.job)
  }

  func annotations(jobID: Int) async throws -> [CIAnnotation] {
    try await send(Commands.CiJobAnnotations.self, .init(repoRoot: repoRoot, jobId: jobID)).enumerated()
      .map { CIMapping.annotation($1, jobID: jobID, index: $0) }
  }

  func log(jobID: Int) async throws -> String {
    try await send(Commands.CiJobLog.self, .init(repoRoot: repoRoot, jobId: jobID)).text
  }

  func artifacts(runID: Int) async throws -> [CIArtifact] {
    try await send(Commands.CiListArtifacts.self, .init(repoRoot: repoRoot, runId: runID)).map(CIMapping.artifact)
  }

  /// One request: the hundred newest runs cover every branch that saw CI lately.
  func branchStatuses() async throws -> [String: BranchCIStatus] {
    BranchCIStatus.index(try await runs(CIRunQuery(limit: 100)))
  }

  /// Read a chunk at a time, so the zip lands on this Mac even when the host is another computer.
  static let chunkBytes = 4 * 1024 * 1024

  /// The host downloads the zip next to itself; this pulls it over and always frees the host's copy.
  func downloadArtifact(id: Int, to destination: URL) async throws {
    let staged = try await send(Commands.CiStageArtifact.self, .init(repoRoot: repoRoot, artifactId: id))
    let outcome: Result<Void, any Error>
    do {
      try await receive(staged.token, size: Int(staged.size), to: destination)
      outcome = .success(())
    } catch {
      outcome = .failure(error)
    }
    // Its own task, so a cancelled download still releases.
    await Task { _ = try? await send(Commands.CiReleaseStagedArtifact.self, .init(token: staged.token)) }.value
    try outcome.get()
  }

  /// Into a hidden file beside `destination`, moved into place only once whole.
  private func receive(_ token: String, size: Int, to destination: URL) async throws {
    let files = FileManager.default
    let partial = destination.deletingLastPathComponent()
      .appendingPathComponent(".\(destination.lastPathComponent).download")
    guard files.createFile(atPath: partial.path, contents: nil) else {
      throw HostingError.unsupported("Couldn't write to \(destination.deletingLastPathComponent().path).")
    }
    do {
      let handle = try FileHandle(forWritingTo: partial)
      defer { try? handle.close() }
      var offset = 0
      while true {
        try Task.checkCancellation()
        let chunk = try await send(
          Commands.CiReadStagedArtifact.self, .init(token: token, offset: offset, length: Self.chunkBytes))
        guard let data = Data(base64Encoded: chunk.data) else {
          throw HostingError.unsupported("The artifact arrived unreadable.")
        }
        try handle.write(contentsOf: data)
        offset += data.count
        if chunk.eof { break }
        if data.isEmpty { throw HostingError.unsupported("The artifact stopped arriving.") }
      }
      guard offset == size else { throw HostingError.unsupported("The artifact arrived incomplete.") }
      try handle.close()
      if files.fileExists(atPath: destination.path) { try files.removeItem(at: destination) }
      try files.moveItem(at: partial, to: destination)
    } catch {
      try? files.removeItem(at: partial)
      throw error
    }
  }

  func rerun(runID: Int, failedOnly: Bool) async throws {
    _ = try await send(Commands.CiRerun.self, .init(repoRoot: repoRoot, runId: runID, failedOnly: failedOnly))
  }

  func cancel(runID: Int) async throws {
    _ = try await send(Commands.CiCancel.self, .init(repoRoot: repoRoot, runId: runID))
  }

  func workflowFile(path: String, ref: String) async throws -> String {
    try await send(Commands.CiWorkflowFile.self, .init(repoRoot: repoRoot, path: path, ref: ref))
  }

  func dispatch(_ dispatch: CIDispatch) async throws {
    _ = try await send(
      Commands.CiDispatch.self,
      .init(
        repoRoot: repoRoot, workflowId: dispatch.workflowID, ref: dispatch.ref,
        inputs: dispatch.inputs.isEmpty ? nil : dispatch.inputs))
  }

  /// A host's refusal in its own words, which already says what to fix (no `gh`, no GitHub remote).
  private func send<C: RemoteCommand>(_ command: C.Type, _ params: C.Params) async throws -> C.Result {
    do {
      guard let hostId else { return try await backend.request(command, params) }
      return try await HostRouter.$pinned.withValue(hostId) { try await backend.request(command, params) }
    } catch where !HostStore.isCancellation(error) {
      throw HostingError.unsupported(HostStore.describe(error))
    }
  }
}
