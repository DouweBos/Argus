import ArgusCore
import ArgusUI
import SwiftUI

extension View {
  /// Reference cards from the desktop's stores; a card opens its screen as its pill does.
  func macReferenceCards(_ model: DesktopModel) -> some View {
    environment(
      \.referenceCards,
      .shared(
        host: model.store, automations: model.automations, pullRequests: model.pullRequests,
        proposal: { id in model.inbox.proposal(id: id).map { AnyView(ProposalReferenceCard(proposal: $0)) } },
        loadProposal: { _ in if !model.inbox.loaded { await model.inbox.refresh() } },
        open: { reference in
          MacTelemetry.capture(.referenceCardOpened(kind: reference.kind))
          model.showAssistantRoute(reference.path)
        })
    )
    .environment(
      \.openCiRun,
      OpenCiRunAction { target in
        MacTelemetry.capture(.referenceCardOpened(kind: .ciRun))
        model.openCiRun(target)
      })
  }
}

extension DesktopModel {
  /// A run, job or check from a chat card: the session's Actions view (one navigation), else the browser.
  func openCiRun(_ target: CiRunTarget) {
    switch target.destination {
    case .route(let route):
      openSceneWindow?("main")
      navigate(route)
    case .web(let url):
      TranscriptSystem.open(url)
    case nil:
      NSSound.beep()
    }
  }
}

/// The inbox's proposal card, decided ones included.
private struct ProposalReferenceCard: View {
  @Environment(DesktopModel.self) private var model
  @Environment(\.referenceCardsInRunReport) private var inRunReport
  let proposal: ArgusProtocol.Proposal

  var body: some View {
    ProposalCardView(
      proposal: proposal,
      decided: AutomationText.decidedNote(
        proposal, automation: model.automations.automations.first { $0.id == proposal.automationId }?.name),
      openable: true, linksRun: !inRunReport)
  }
}
