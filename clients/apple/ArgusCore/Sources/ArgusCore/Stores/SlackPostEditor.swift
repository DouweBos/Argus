import ArgusKit
import Foundation
import Observation

/// Editing and deleting the replies a teammate posted to Slack, from the
/// thread's chat. One per store, so an edit survives its row being redrawn.
@MainActor
@Observable
public final class SlackPostEditor {
  public struct Draft: Equatable, Sendable {
    public var threadId: String
    public var ts: String
    public var text: String
  }

  public struct Target: Equatable, Sendable, Identifiable {
    public var threadId: String
    public var ts: String
    public var id: String { ts }
  }

  /// The reply open in its inline editor.
  public var draft: Draft?
  /// The reply waiting on "Delete from Slack?".
  public var confirmingDelete: Target?
  public private(set) var busy = false
  /// Slack's refusal, beside the reply it was about.
  public private(set) var error: (ts: String, message: String)?

  @ObservationIgnored unowned let store: TeammatesStore

  init(store: TeammatesStore) {
    self.store = store
  }

  public func isEditing(_ post: RemoteMessageSlackPost) -> Bool { draft?.ts == post.ts }

  public func errorMessage(for post: RemoteMessageSlackPost) -> String? {
    error?.ts == post.ts ? error?.message : nil
  }

  public func begin(_ post: RemoteMessageSlackPost, text: String) {
    error = nil
    draft = Draft(threadId: post.threadId, ts: post.ts, text: text)
  }

  public func cancel() {
    draft = nil
    error = nil
  }

  /// Saves the open draft; on a refusal the editor stays open with the reason.
  public func save() async {
    guard let draft, !busy else { return }
    let text = draft.text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    busy = true
    defer { busy = false }
    do {
      _ = try await request(
        ArgusProtocol.Methods.TeammatesEditSlackPost.self,
        .init(threadId: draft.threadId, ts: draft.ts, text: text))
      self.draft = nil
      error = nil
      await refetch(draft.threadId)
    } catch {
      self.error = (draft.ts, HostStore.describe(error))
    }
  }

  public func confirmDelete(_ post: RemoteMessageSlackPost) {
    error = nil
    confirmingDelete = Target(threadId: post.threadId, ts: post.ts)
  }

  public func delete() async {
    guard let target = confirmingDelete, !busy else { return }
    confirmingDelete = nil
    busy = true
    defer { busy = false }
    do {
      _ = try await request(
        ArgusProtocol.Methods.TeammatesDeleteSlackPost.self, .init(threadId: target.threadId, ts: target.ts))
      if draft?.ts == target.ts { draft = nil }
      await refetch(target.threadId)
    } catch {
      self.error = (target.ts, HostStore.describe(error))
    }
  }

  /// The thread's teammate's threads, which carry the posts as they now stand.
  private func refetch(_ threadId: String) async {
    guard let teammateId = store.threadsById.first(where: { $0.value.contains { $0.id == threadId } })?.key
    else { return }
    await store.loadThreads(teammateId: teammateId)
  }

  private func request<C: RemoteCommand>(_ command: C.Type, _ params: C.Params) async throws -> C.Result {
    guard let backend = store.host.backend else { throw CancellationError() }
    return try await backend.request(command, params)
  }
}
