import ArgusKit
import Foundation

/// The content block an agent is writing right now, grown by `agent.draft`.
/// Never part of the transcript: the finished message replaces it.
public struct AgentReplyDraft: Equatable, Sendable {
  public enum Kind: Sendable {
    case text, thinking
  }

  public var id: String
  public var kind: Kind
  public var text: String

  public init(id: String, kind: Kind, text: String) {
    self.id = id
    self.kind = kind
    self.text = text
  }
}

extension HostStore {
  func receiveDraft(_ payload: ArgusProtocol.Events.AgentDraft) {
    let held = draftsByAgent[payload.agentId]
    let next = Self.applying(payload.draft, to: held)
    if next != held { draftsByAgent[payload.agentId] = next }
  }

  func clearDraft(_ agentId: String) {
    if draftsByAgent[agentId] != nil { draftsByAgent[agentId] = nil }
  }

  /// A delta carrying the message a text draft was becoming makes the draft redundant,
  /// in the same mutation, so the swap never shows both or neither.
  func settleDraft(_ agentId: String, landed messages: [RemoteMessage]) {
    guard let draft = draftsByAgent[agentId], draft.kind == .text,
      Self.draftLanded(draft.text, in: messages)
    else { return }
    draftsByAgent[agentId] = nil
  }

  /// One `agent.draft` patch over the held draft. Offsets count UTF-16 code units;
  /// a new block starts at 0, and anything that doesn't line up drops the draft.
  public nonisolated static func applying(
    _ patch: ArgusProtocol.EventsTypes.AgentDraftPayloadDraft?, to held: AgentReplyDraft?
  ) -> AgentReplyDraft? {
    guard let patch else { return nil }
    let kind: AgentReplyDraft.Kind
    switch patch.kind {
    case .text: kind = .text
    case .thinking: kind = .thinking
    default: return held
    }
    if patch.offset == 0 { return AgentReplyDraft(id: patch.id, kind: kind, text: patch.text) }
    guard let held, held.id == patch.id, patch.offset > 0 else { return nil }
    let units = held.text.utf16
    if patch.offset == units.count { return AgentReplyDraft(id: held.id, kind: kind, text: held.text + patch.text) }
    guard patch.offset < units.count, let kept = String(units.prefix(patch.offset)) else { return nil }
    return AgentReplyDraft(id: held.id, kind: kind, text: kept + patch.text)
  }

  /// Whether an assistant message among `messages` holds what the draft has written so far.
  public nonisolated static func draftLanded(_ draft: String, in messages: [RemoteMessage]) -> Bool {
    let probe = String(draft.trimmingCharacters(in: .whitespacesAndNewlines).prefix(160))
    guard !probe.isEmpty else { return false }
    return messages.contains { message in
      message.role == .assistant && message.textBlocks.contains { $0.contains(probe) }
    }
  }
}
