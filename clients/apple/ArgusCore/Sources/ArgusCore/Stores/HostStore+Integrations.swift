import ArgusKit
import Foundation

/// Linear and Figma as the computer has them connected. The secret never
/// leaves the computer, so connecting is the Mac app's (or the desktop's) job.
extension HostStore {
  public typealias LinearIssue = ArgusProtocol.LinearIssue
  public typealias LinearIssueDetail = ArgusProtocol.LinearIssueDetail
  public typealias LinearWorkflowState = ArgusProtocol.LinearWorkflowState
  public typealias LinearIssueScope = ArgusProtocol.LinearIssueScope

  /// Linear is connected and its key still works.
  public var linearConnected: Bool {
    integrations.contains { $0.id == .linear && $0.connected && !$0.needsReauth }
  }

  public func loadIntegrations() async {
    guard let backend else { return }
    do {
      integrations = try await backend.request(
        ArgusProtocol.Methods.IntegrationsList.self, .init()
      ).integrations
    } catch {
      // An older computer has no integrations to offer.
      integrations = []
    }
  }

  /// No query: the connected user's open issues in `scope`. Throws the
  /// computer's own sentence, for the picker to show in place.
  public func linearIssues(
    query: String, scope: LinearIssueScope? = nil, limit: Int? = nil
  ) async throws -> [LinearIssue] {
    guard let backend else { return [] }
    let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
    return try await backend.request(
      ArgusProtocol.Methods.LinearIssues.self,
      .init(query: term.isEmpty ? nil : term, scope: term.isEmpty ? scope : nil, limit: limit)
    ).issues
  }

  /// The whole issue plus its team's workflow; nil issue when Linear has none.
  public func linearIssue(ref: String) async throws -> (issue: LinearIssueDetail?, states: [LinearWorkflowState]) {
    guard let backend else { return (nil, []) }
    let result = try await backend.request(ArgusProtocol.Methods.LinearIssue.self, .init(ref: ref))
    return (result.issue, result.states)
  }

  /// An issue a chat links to, held for its card; a failed read leaves it unknown, to be asked again.
  public func loadLinkedLinearIssue(ref: String) async {
    guard let found = try? await linearIssue(ref: ref) else { return }
    linkedLinearIssues[ref] = .some(found.issue.map { LinearIssue($0) })
  }

  /// A team's whole workflow. Admin-tier, so only this Mac's own host answers; empty elsewhere.
  public func linearTeamStates(teamId: String) async throws -> [LinearWorkflowState] {
    guard let backend, backend.kind == .local else { return [] }
    return try await backend.request(ArgusProtocol.Commands.LinearTeamStates.self, .init(teamId: teamId))
  }

  /// Moves an issue to another state or priority, as the connected user.
  public func updateLinearIssue(id: String, stateId: String? = nil, priority: Int? = nil) async throws
    -> LinearIssue?
  {
    guard let backend else { return nil }
    return try await backend.request(
      ArgusProtocol.Methods.LinearUpdateIssue.self, .init(issueId: id, stateId: stateId, priority: priority)
    ).issue
  }

  /// `parentId` replies in that comment's thread.
  public func commentOnLinearIssue(id: String, body: String, parentId: String? = nil) async throws {
    guard let backend else { return }
    try await backend.request(
      ArgusProtocol.Methods.LinearComment.self, .init(issueId: id, body: body, parentId: parentId))
  }

  /// Linear uploads come back as files on the host, so only this Mac's own host can show them.
  public var showsLinearMedia: Bool { backend?.kind == .local }

  /// A Linear upload downloaded into the host's cache, with the signed-in credential.
  public func linearMedia(url: String) async throws -> URL? {
    guard let backend, backend.kind == .local else { return nil }
    let result = try await backend.request(ArgusProtocol.Commands.LinearMedia.self, .init(url: url))
    return URL(fileURLWithPath: result.path)
  }

  /// The session already working on the issue, across every loaded project.
  public func session(workingOn issue: LinearIssue) -> RemoteSession? {
    LinearIssueBoard.session(for: issue, in: sessionsByRepo.values.joined())
  }

  /// Open issues in the project's GitHub repository; no query is the ones
  /// assigned to you. Nil when the project isn't on GitHub (or the computer
  /// is too old to say); throws the computer's own sentence otherwise.
  public func githubIssues(repoRoot: String, query: String, limit: Int? = nil) async throws
    -> [ArgusProtocol.GithubIssue]?
  {
    guard let backend else { return nil }
    let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
    let result = try await backend.request(
      ArgusProtocol.Methods.GithubIssues.self,
      .init(repoRoot: repoRoot, query: term.isEmpty ? nil : term, limit: limit))
    githubIssueRepos[repoRoot] = result.available
    return result.available ? result.issues : nil
  }

  /// Asks once per project whether its issues can come from GitHub. A `gh`
  /// failure still counts as GitHub, so the picker can say what went wrong.
  public func loadGithubIssueAvailability(repoRoot: String) async {
    guard githubIssueRepos[repoRoot] == nil else { return }
    do {
      _ = try await githubIssues(repoRoot: repoRoot, query: "", limit: 1)
    } catch {
      githubIssueRepos[repoRoot] = !Self.describe(error).contains("unknown method")
    }
  }

  /// Where the issue picker can look for this project.
  public func issueSources(repoRoot: String?) -> [IssueSource] {
    var sources: [IssueSource] = []
    if linearConnected { sources.append(.linear) }
    if let repoRoot, githubIssueRepos[repoRoot] == true { sources.append(.github) }
    return sources
  }

  /// One worktree session per issue (on Linear's branch name, or `42-<title>`
  /// for GitHub), each with an agent the computer starts on the issue once
  /// setup finishes.
  public func startFromIssues(
    _ issues: [PickedIssue], repoRoot: String, baseBranch: String?, prompt: String,
    model: String?, permissionMode: RemotePermissionMode?, runnerId: String?
  ) async -> [RemoteSession] {
    var started: [RemoteSession] = []
    for issue in issues {
      var branch = ""
      var linearIssue: String?
      var githubIssue: String?
      switch issue {
      case .linear(let linear):
        branch = linear.branchName
        linearIssue = linear.identifier
      case .github(let github):
        githubIssue = github.url
      }
      if let session = await createSession(
        repoRoot: repoRoot, branch: branch, description: issue.identifier,
        baseBranch: baseBranch, prompt: prompt.isEmpty ? nil : prompt,
        model: model, permissionMode: permissionMode, runnerId: runnerId,
        linearIssue: linearIssue, githubIssue: githubIssue)
      {
        started.append(session)
      }
    }
    return started
  }
}
