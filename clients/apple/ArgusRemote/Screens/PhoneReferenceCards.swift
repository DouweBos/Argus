import ArgusCore
import ArgusUI
import SwiftUI

extension View {
  /// Reference cards from the phone's stores; a card opens its screen as its pill does.
  func phoneReferenceCards(
    host: HostStore, automations: AutomationsStore, proposals: ProposalsStore, pullRequests: PullRequestsStore
  ) -> some View {
    environment(
      \.referenceCards,
      .shared(
        host: host, automations: automations, pullRequests: pullRequests,
        proposal: { id in proposals.cached(id: id).map { AnyView(ProposalReferenceCard(proposal: $0)) } },
        loadProposal: { id in if proposals.cached(id: id) == nil { await proposals.load(id: id) } },
        open: { reference in
          Telemetry.capture(.referenceCardOpened(kind: reference.kind))
          NotificationRouter.shared.openAssistantRoute(reference.path, via: .chat)
        })
    )
    .environment(
      \.openCiRun,
      OpenCiRunAction { target in
        Telemetry.capture(.referenceCardOpened(kind: .ciRun))
        NotificationRouter.shared.openCiRun(target)
      })
  }
}

/// The decidable proposal card; under a run's report it opens the proposal rather than the run.
private struct ProposalReferenceCard: View {
  @Environment(\.referenceCardsInRunReport) private var inRunReport
  let proposal: RemoteProposal

  var body: some View {
    DecidableProposalCard(proposal: proposal, inRun: inRunReport)
  }
}
