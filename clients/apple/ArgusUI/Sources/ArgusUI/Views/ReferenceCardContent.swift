import ArgusCore
import SwiftUI

/// An agent a message links to: its row, with when it was last at it and the session it runs in.
struct AgentReferenceCard: View {
  @Environment(HostStore.self) private var host
  let agent: RemoteAgentStatus

  var body: some View {
    AgentRow(
      name: Labels.agentName(agent), status: agent.status, attention: Labels.awaitingLabel(agent),
      meta: [agent.lastActivityAt.map { Labels.timeAgo($0) }, agent.sessionLabel]
        .compactMap { $0 }.filter { !$0.isEmpty && $0 != Labels.agentName(agent) }.joined(separator: " · "),
      project: agent.projectName, projectKey: host.repoRoot(ofAgent: agent))
  }
}

/// A pull request a message links to: number and title, its state, checks and review.
struct PullRequestReferenceCard: View {
  @Environment(\.theme) private var theme
  @Environment(\.ciCardSource) private var ciSource
  @Environment(\.transcriptSessionId) private var transcriptSessionId
  let detail: RemotePullRequestDetail
  /// The list's review decision; the detail doesn't carry one.
  let reviewDecision: String?

  private var state: RemoteSessionPullRequest.State {
    detail.merged ? .merged : detail.state.lowercased() == "closed" ? .closed : detail.isDraft ? .draft : .open
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      summary
      // Pending or failing checks, or a watched pull request: its checks as live job rows.
      if checks.map({ $0.tone != .success }) ?? false || ciSource == .toolCall {
        CiChecksLiveRows(repo: detail.repo, number: Int(detail.number), sessionId: transcriptSessionId)
      }
    }
  }

  private var summary: some View {
    HStack(alignment: .top, spacing: 10) {
      PullRequestStateIcon(.init(number: detail.number, state: state, url: detail.url), size: 14, opensPullRequest: false)
        .padding(.top, 2)
      VStack(alignment: .leading, spacing: 4) {
        Text("\(PullRequestLabels.ref(number: detail.number, url: detail.url)) \(detail.title)")
          .font(.scaled(size: 14, weight: .medium))
          .foregroundStyle(theme.text)
          .lineLimit(2)
          .multilineTextAlignment(.leading)
        HStack(spacing: 6) {
          Badge(label: stateLabel, tone: stateTone)
          if let checks { Badge(label: checks.label, tone: checks.tone) }
          if let decision = reviewDecision, let review = PullRequestLabels.review(decision) {
            Badge(label: review.label, tone: review.tone)
          }
          Text(detail.repo).font(.scaled(size: 12)).foregroundStyle(theme.textMuted).lineLimit(1)
        }
      }
      Spacer(minLength: 0)
    }
  }

  private var stateLabel: String {
    switch state {
    case .open: "Open"
    case .draft: "Draft"
    case .merged: "Merged"
    case .closed: "Closed"
    }
  }

  private var stateTone: Tone {
    switch state {
    case .open: .prOpen
    case .draft: .prDraft
    case .merged: .prMerged
    case .closed: .prClosed
    }
  }

  private var checks: (label: String, tone: Tone)? {
    guard !detail.checks.isEmpty else { return nil }
    let tones = detail.checks.map(\.tone)
    let failed = tones.filter { $0 == .danger }.count
    if failed > 0 { return ("\(failed) check\(failed == 1 ? "" : "s") failing", .danger) }
    if tones.contains(.warning) { return ("Checks running", .warning) }
    return ("Checks passed", .success)
  }
}

extension ReferenceCardResolver {
  /// Agents, sessions, PRs, issues and runs from the stores both apps share; proposals come from
  /// the app, which owns their actions.
  @MainActor
  public static func shared(
    host: HostStore, automations: AutomationsStore, pullRequests: PullRequestsStore,
    proposal: @escaping @MainActor (String) -> AnyView?,
    loadProposal: @escaping @MainActor (String) async -> Void,
    open: @escaping @MainActor (EntityReference) -> Void
  ) -> ReferenceCardResolver {
    ReferenceCardResolver(
      card: { reference in
        switch reference.target {
        case .agent(_, let id):
          guard !host.goneAgents.contains(id), let agent = agent(id, in: host) else { return nil }
          return AnyView(AgentReferenceCard(agent: agent))
        case .session(let id):
          guard let session = host.session(id: id) else { return nil }
          let agents = (host.agentsByRepo[session.repoRoot] ?? []).filter { $0.sessionId == id }
          return AnyView(SessionRow(session: session, agents: agents, git: host.gitStatusBySession[id], detailed: true))
        case .proposal(let id):
          return proposal(id)
        case .pullRequest(let repo, let number):
          guard let detail = pullRequestDetail(repo, number, in: pullRequests) else { return nil }
          let listed = pullRequests.pullRequests.first { $0.id == detail.id }
          let open = !detail.merged && detail.state.lowercased() == "open"
          return AnyView(
            PullRequestReferenceCard(detail: detail, reviewDecision: listed?.reviewDecision)
              // An open PR still changes (ready for review, merged); re-read it while it's on screen.
              .task(id: open ? reference.key : nil) {
                guard open else { return }
                while (try? await Task.sleep(for: pullRequestRefresh)) != nil {
                  await pullRequests.loadDetail(repo: repo, number: number, quietly: true)
                }
              })
        case .issue(let identifier):
          guard case .some(.some(let issue)) = host.linkedLinearIssues[identifier] else { return nil }
          return AnyView(LinearIssueCard(issue: issue, agentOnIt: host.session(workingOn: issue) != nil))
        case .run(_, let id):
          guard let run = automations.runs.first(where: { $0.id == id }) ?? automations.detailByRun[id]?.run else {
            return nil
          }
          return AnyView(RunRow(run: run, showName: true))
        case .ciRun(let repo, let session, let run):
          // Reads and refreshes itself while it's on screen.
          return AnyView(CiRunLiveCard(repo: repo, sessionId: session, runId: run, label: reference.label))
        }
      },
      load: { reference in
        switch reference.target {
        case .agent(_, let id):
          if agent(id, in: host) == nil { await host.loadAgentStatus(agentId: id) }
        case .session(let id):
          if host.session(id: id) == nil { await host.adoptSession(id: id) }
          if host.gitStatusBySession[id] == nil, host.session(id: id) != nil { await host.loadGitStatus(sessionId: id) }
        case .proposal(let id):
          await loadProposal(id)
        case .pullRequest(let repo, let number):
          // Always: a copy read earlier may say draft or open long after it changed.
          await pullRequests.loadDetail(repo: repo, number: number, quietly: true)
        case .issue(let identifier):
          if host.linkedLinearIssues[identifier] == nil { await host.loadLinkedLinearIssue(ref: identifier) }
        case .run(_, let id):
          if !automations.runs.contains(where: { $0.id == id }), automations.detailByRun[id] == nil {
            await automations.loadRun(id: id)
          }
        case .ciRun:
          break
        }
      },
      open: open)
  }

  /// How often an open PR's card re-reads it while on screen, as on Android.
  static let pullRequestRefresh: Duration = .seconds(30)

  @MainActor
  private static func agent(_ id: String, in host: HostStore) -> RemoteAgentStatus? {
    host.statusByAgent[id] ?? host.recentAgents.first { $0.agentId == id }
      ?? host.agentsByRepo.values.joined().first { $0.agentId == id }
  }

  /// An agent's link may spell the repo in another case than `gh` does.
  @MainActor
  private static func pullRequestDetail(_ repo: String, _ number: Int, in store: PullRequestsStore)
    -> RemotePullRequestDetail?
  {
    store.detailById["\(repo)#\(number)"]
      ?? store.detailById.values.first { $0.number == number && $0.repo.lowercased() == repo.lowercased() }
  }
}
