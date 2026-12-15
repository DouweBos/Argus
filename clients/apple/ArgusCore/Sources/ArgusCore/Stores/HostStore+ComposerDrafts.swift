import ArgusKit
import Foundation

/// One write to (or read of) an agent's shared composer draft.
public struct ComposerDraftRequest: Sendable {
  public enum Action: Sendable {
    case get
    case setText(String)
    case addImages([ArgusProtocol.ComposerDraftImage])
    case removeImage(id: String)
    case setImageEdits(id: String, edits: ArgusProtocol.ComposerDraftImageEdits?)
    case setElements([ArgusProtocol.ComposerDraftElement])
    /// Only when no send will clear it on the host (a local `/command`).
    case clear
  }

  public var agentId: String
  public var action: Action
  /// The composer instance writing, so it can skip its own events.
  public var origin: String?
  public var client: ArgusProtocol.ComposerDraftClient?

  public init(
    agentId: String, action: Action, origin: String? = nil, client: ArgusProtocol.ComposerDraftClient? = nil
  ) {
    self.agentId = agentId
    self.action = action
    self.origin = origin
    self.client = client
  }
}

/// What an open composer hears about its shared draft.
public enum ComposerDraftSignal: Sendable {
  case change(ArgusProtocol.ComposerDraftChange)
  /// The connection came back: re-read the draft and push what was written offline.
  case reconnected
}

/// Agents' unsent composer drafts, kept on the host so they follow the user between devices.
extension HostStore {
  /// The draft after the write; nil for `clear`. Throws `unsupported` on a host without drafts.
  @discardableResult
  public func composerDraft(_ request: ComposerDraftRequest) async throws -> ArgusProtocol.ComposerDraft? {
    guard let backend else { throw Transport.TransportError.notReady }
    typealias M = ArgusProtocol.Methods
    let (agentId, origin, client) = (request.agentId, request.origin, request.client)
    switch request.action {
    case .get:
      return try await backend.request(M.AgentsDraftGet.self, .init(agentId: agentId)).draft
    case .setText(let text):
      return try await backend.request(
        M.AgentsDraftSetText.self, .init(agentId: agentId, text: text, origin: origin, client: client)
      ).draft
    case .addImages(let images):
      return try await backend.request(
        M.AgentsDraftAddImages.self, .init(agentId: agentId, images: images, origin: origin, client: client)
      ).draft
    case .removeImage(let id):
      return try await backend.request(
        M.AgentsDraftRemoveImage.self, .init(agentId: agentId, imageId: id, origin: origin, client: client)
      ).draft
    case .setImageEdits(let id, let edits):
      return try await backend.request(
        M.AgentsDraftSetImageEdits.self,
        .init(agentId: agentId, imageId: id, edits: edits, origin: origin, client: client)
      ).draft
    case .setElements(let elements):
      return try await backend.request(
        M.AgentsDraftSetElements.self,
        .init(agentId: agentId, pickedElements: elements, origin: origin, client: client)
      ).draft
    case .clear:
      try await backend.request(M.AgentsDraftClear.self, .init(agentId: agentId, origin: origin, client: client))
      return nil
    }
  }

  /// Calls `handler` with every draft change and reconnect for as long as `owner` lives.
  public func observeComposerDrafts(
    owner: AnyObject, _ handler: @escaping @MainActor (ComposerDraftSignal) -> Void
  ) {
    composerDraftObservers.removeAll { $0.owner == nil }
    composerDraftObservers.append(ComposerDraftObserver(owner: owner, handler: handler))
  }

  func notifyComposerDrafts(_ signal: ComposerDraftSignal) {
    composerDraftObservers.removeAll { $0.owner == nil }
    for observer in composerDraftObservers { observer.handler(signal) }
  }

  func receiveComposerDraft(_ envelope: EventEnvelope) {
    guard !composerDraftObservers.isEmpty,
      let change = try? ProtocolCodec.convert(envelope.payload, to: ArgusProtocol.Events.AgentComposerDraft.self)
    else { return }
    notifyComposerDrafts(.change(change))
  }
}

/// Held weakly, so a composer that went away drops out on its own.
struct ComposerDraftObserver {
  weak var owner: AnyObject?
  let handler: @MainActor (ComposerDraftSignal) -> Void
}
