import ArgusCore
import ArgusKit
import Foundation

/// Time and timers for the shared draft, so tests can run the hold and debounce by hand.
public struct SharedDraftClock {
  /// Epoch milliseconds.
  public var now: @MainActor () -> Double
  /// Runs `action` after `ms`; the returned closure cancels it.
  public var after: @MainActor (_ ms: Double, _ action: @escaping @MainActor () -> Void) -> @MainActor () -> Void

  public init(
    now: @escaping @MainActor () -> Double,
    after: @escaping @MainActor (Double, @escaping @MainActor () -> Void) -> @MainActor () -> Void
  ) {
    self.now = now
    self.after = after
  }

  public static var live: SharedDraftClock {
    SharedDraftClock(
      now: { Date().timeIntervalSince1970 * 1000 },
      after: { ms, action in
        let task = Task { @MainActor in
          try? await Task.sleep(for: .milliseconds(Int(max(0, ms))))
          guard !Task.isCancelled else { return }
          action()
        }
        return { task.cancel() }
      })
  }
}

/// What the device keeps beside its draft copy for the merge on open and reconnect.
struct SharedDraftCache: Codable, Equatable {
  var textDirty = false
  var syncedImageIds: [String] = []
  var dirtyEditIds: [String] = []
  var elementsDirty = false

  static let kind = "shared"
  /// The images' ids, matched by position like their edits.
  static let imageIdsKind = "image-ids"
}

/// One composer's side of the shared draft.
@MainActor
final class SharedDraftState {
  /// This composer instance, so it skips its own changes coming back.
  let origin = UUID().uuidString.lowercased()
  let client = ArgusProtocol.ComposerDraftClient.current
  let clock: SharedDraftClock
  var sync = ComposerDraftSync.initialTextState()
  var cache = SharedDraftCache()
  /// The host has no shared drafts: stay local, quietly.
  var unsupported = false
  var observing = false
  /// Set while the text changes for any reason but the user typing.
  var quiet = false
  /// Bumped per keystroke, so a push answer only clears the dirty flag for the text it carried.
  var textEdits = 0
  var cancelPush: (@MainActor () -> Void)?
  var cancelHold: (@MainActor () -> Void)?
  /// Until then, the host's `cleared` is the echo of this composer's own send.
  var ownClearUntil: Double = 0

  init(clock: SharedDraftClock) { self.clock = clock }

  func cancelTimers() {
    cancelPush?()
    cancelPush = nil
    cancelHold?()
    cancelHold = nil
  }
}

/// The agent's draft shared through the host (spec/composites/shared-drafts.md).
/// The start composer has no agent to share under and stays local.
extension ComposerModel {
  var sharesDraft: Bool { starter == nil && !shared.unsupported }

  /// A send that was already cleared here: how long its `cleared` echo may take to come back.
  static let ownClearWindowMs: Double = 10_000

  // MARK: Open and reconnect

  func startSharing() async {
    guard sharesDraft else { return }
    if !shared.observing {
      shared.observing = true
      host.observeComposerDrafts(owner: self) { [weak self] in self?.receive($0) }
    }
    await mergeWithHost()
  }

  /// The host's draft against this device's copy; whatever was written here offline goes up.
  func mergeWithHost() async {
    guard let draft = await pushDraft(.get) else { return }
    let hostImages = draft.images.compactMap { wire -> PendingImage? in
      guard var local = images.first(where: { $0.draftId == wire.id }) else { return PendingImage(wire: wire) }
      local.edits = wire.edits.map(ImageEdits.init(wire:)) ?? ImageEdits()
      local.source = wire.source
      return local
    }
    let cache = shared.cache
    let merged = ComposerDraftSync.mergeDraftOnLoad(
      host: (draft.text, hostImages, draft.pickedElements.compactMap(PickedElement.init(wire:))),
      local: .init(
        text: text, textDirty: cache.textDirty, images: images, syncedImageIds: cache.syncedImageIds,
        dirtyEditIds: cache.dirtyEditIds, elements: elements, elementsDirty: cache.elementsDirty),
      id: \.draftId)
    shared.cancelHold?()
    shared.sync = ComposerDraftSync.TextState(rev: draft.textRev, lastTypedAt: shared.sync.lastTypedAt)
    if merged.text != text { applyRemoteText(merged.text) }
    shared.cache.textDirty = merged.push.text != nil
    images = merged.images
    elements = merged.elements
    let removed = Set(merged.push.removeImageIds)
    shared.cache.syncedImageIds = draft.images.map(\.id).filter { !removed.contains($0) }
    saveImages()
    saveElements()
    saveSharedCache()

    if merged.push.text != nil { await pushText() }
    if !merged.push.addImages.isEmpty { await pushDraft(.addImages(merged.push.addImages.map(\.wire))) }
    for id in merged.push.removeImageIds { await pushDraft(.removeImage(id: id)) }
    for id in merged.push.editImageIds {
      if let image = images.first(where: { $0.draftId == id }) { await pushEdits(image.edits, forImage: image.id) }
    }
    if merged.push.elements != nil { await pushElements() }
  }

  // MARK: Writes

  /// Sends one write; nil when it failed or the host has no shared drafts.
  @discardableResult
  func pushDraft(_ action: ComposerDraftRequest.Action) async -> ArgusProtocol.ComposerDraft? {
    guard sharesDraft else { return nil }
    do {
      let draft = try await host.composerDraft(
        ComposerDraftRequest(agentId: agentId, action: action, origin: shared.origin, client: shared.client))
      // A read leaves the synced ids to the merge, which compares against the old ones.
      if let draft, !isRead(action) {
        shared.cache.syncedImageIds = draft.images.map(\.id)
        saveSharedCache()
      }
      return draft
    } catch {
      if HostStore.unsupportedMethod(error) != nil {
        shared.unsupported = true
        shared.cancelTimers()
      }
      return nil
    }
  }

  private func isRead(_ action: ComposerDraftRequest.Action) -> Bool {
    if case .get = action { return true }
    return false
  }

  /// The user typed: the text goes up once they pause.
  func sharedTextChanged() {
    guard sharesDraft, !shared.quiet else { return }
    shared.sync = ComposerDraftSync.noteLocalTyping(shared.sync, now: shared.clock.now())
    shared.textEdits += 1
    if !shared.cache.textDirty {
      shared.cache.textDirty = true
      saveSharedCache()
    }
    shared.cancelPush?()
    shared.cancelPush = shared.clock.after(ComposerDraftSync.pushDebounceMs) { [weak self] in
      Task { await self?.pushText() }
    }
  }

  func pushText() async {
    shared.cancelPush?()
    shared.cancelPush = nil
    guard shared.cache.textDirty else { return }
    let edit = shared.textEdits
    guard let draft = await pushDraft(.setText(text)) else { return }
    shared.sync = ComposerDraftSync.notePushed(shared.sync, rev: draft.textRev)
    if edit == shared.textEdits {
      shared.cache.textDirty = false
      saveSharedCache()
    }
  }

  func sharedImagesAdded(_ added: [PendingImage]) {
    guard sharesDraft else { return }
    Task { await pushDraft(.addImages(added.map(\.wire))) }
  }

  func sharedImageRemoved(_ id: UUID) {
    guard sharesDraft else { return }
    shared.cache.dirtyEditIds.removeAll { $0 == id.draftId }
    saveSharedCache()
    Task { await pushDraft(.removeImage(id: id.draftId)) }
  }

  func sharedEditsChanged(_ edits: ImageEdits, forImage id: UUID) {
    guard sharesDraft else { return }
    if !shared.cache.dirtyEditIds.contains(id.draftId) { shared.cache.dirtyEditIds.append(id.draftId) }
    saveSharedCache()
    Task { await pushEdits(edits, forImage: id) }
  }

  private func pushEdits(_ edits: ImageEdits, forImage id: UUID) async {
    guard await pushDraft(.setImageEdits(id: id.draftId, edits: edits.isEmpty ? nil : edits.wire)) != nil,
      images.first(where: { $0.id == id })?.edits == edits
    else { return }
    shared.cache.dirtyEditIds.removeAll { $0 == id.draftId }
    saveSharedCache()
  }

  func sharedElementsChanged() {
    guard sharesDraft else { return }
    shared.cache.elementsDirty = true
    saveSharedCache()
    Task { await pushElements() }
  }

  private func pushElements() async {
    let sent = elements
    guard await pushDraft(.setElements(sent.map(\.wire))) != nil, elements == sent else { return }
    shared.cache.elementsDirty = false
    saveSharedCache()
  }

  /// The composer emptied: by a send the host clears the draft itself, otherwise it's told to.
  func sharedDraftCleared(hostClears: Bool) {
    shared.cancelTimers()
    shared.sync.held = nil
    shared.cache = SharedDraftCache()
    draftImages.remove(agentId: agentId, kind: SharedDraftCache.kind)
    guard sharesDraft else { return }
    if hostClears {
      shared.ownClearUntil = shared.clock.now() + Self.ownClearWindowMs
    } else {
      Task { await pushDraft(.clear) }
    }
  }

  func saveSharedCache() {
    guard sharesDraft else { return }
    // Kept even when clean: a missing file means a draft from before sharing.
    draftImages.save([shared.cache], agentId: agentId, kind: SharedDraftCache.kind)
  }

  func loadSharedCache() {
    guard sharesDraft else { return }
    // A draft kept from before sharing has never reached the host: all of it goes up.
    shared.cache =
      draftImages.load(SharedDraftCache.self, agentId: agentId, kind: SharedDraftCache.kind).first
      ?? SharedDraftCache(textDirty: !text.isEmpty, elementsDirty: !elements.isEmpty)
  }

  /// Text written into an agent's saved draft from outside its composer (the code editor's Ask),
  /// so the next open pushes it rather than taking the host's.
  public static func noteDraftTextWritten(agentId: String, draftImages: DraftAttachments = DraftAttachments()) {
    var cache =
      draftImages.load(SharedDraftCache.self, agentId: agentId, kind: SharedDraftCache.kind).first ?? SharedDraftCache()
    cache.textDirty = true
    draftImages.save([cache], agentId: agentId, kind: SharedDraftCache.kind)
  }

  // MARK: Changes from other devices

  func receive(_ signal: ComposerDraftSignal) {
    guard sharesDraft else { return }
    switch signal {
    case .reconnected:
      Task { await mergeWithHost() }
    case .change(let change):
      guard change.agentId == agentId, change.origin != shared.origin else { return }
      apply(change)
    }
  }

  private func apply(_ change: ArgusProtocol.ComposerDraftChange) {
    switch change.kind {
    case .text:
      guard let remote = change.text, let rev = change.textRev else { return }
      receiveRemoteText(remote, rev: rev)
    case .imagesAdded:
      let added = (change.images ?? []).filter { wire in !images.contains { $0.draftId == wire.id } }
      images.append(contentsOf: added.compactMap(PendingImage.init(wire:)))
      shared.cache.syncedImageIds.append(contentsOf: added.map(\.id))
      saveImages()
    case .imageRemoved:
      guard let id = change.imageId else { return }
      images.removeAll { $0.draftId == id }
      shared.cache.syncedImageIds.removeAll { $0 == id }
      shared.cache.dirtyEditIds.removeAll { $0 == id }
      saveImages()
    case .imageEdits:
      guard let id = change.imageId, let index = images.firstIndex(where: { $0.draftId == id }) else { return }
      images[index].edits = change.edits.map(ImageEdits.init(wire:)) ?? ImageEdits()
      shared.cache.dirtyEditIds.removeAll { $0 == id }
      saveImages()
    case .elements:
      elements = (change.pickedElements ?? []).compactMap(PickedElement.init(wire:))
      shared.cache.elementsDirty = false
      saveElements()
    case .cleared:
      receiveCleared(rev: change.textRev)
    default:
      return
    }
    saveSharedCache()
  }

  private func receiveCleared(rev: Int?) {
    shared.sync.rev = max(shared.sync.rev, rev ?? 0)
    // This composer's own send, already cleared here; what's in it now was typed since.
    if shared.clock.now() < shared.ownClearUntil {
      shared.ownClearUntil = 0
      return
    }
    shared.cancelTimers()
    shared.sync.held = nil
    applyRemoteText("")
    images = []
    elements = []
    shared.cache = SharedDraftCache()
    saveImages()
    saveElements()
  }

  private func receiveRemoteText(_ remote: String, rev: Int) {
    let now = shared.clock.now()
    let (state, decision) = ComposerDraftSync.receiveRemoteText(
      shared.sync, remote: (remote, rev), localText: text, now: now)
    shared.sync = state
    switch decision {
    case .apply(let next):
      applyRemoteText(next)
    case .hold(let at):
      scheduleHold(at: at)
    case .ignore:
      // The host holds exactly what shows here.
      if remote == text, shared.cache.textDirty, shared.cancelPush == nil {
        shared.cache.textDirty = false
      }
    }
  }

  private func scheduleHold(at: Double) {
    shared.cancelHold?()
    shared.cancelHold = shared.clock.after(at - shared.clock.now()) { [weak self] in self?.resolveHold() }
  }

  func resolveHold() {
    shared.cancelHold = nil
    let (state, decision) = ComposerDraftSync.resolveHeldText(shared.sync, localText: text, now: shared.clock.now())
    shared.sync = state
    switch decision {
    case .apply(let next):
      applyRemoteText(next)
    case .push:
      Task { await pushText() }
    case .wait(let at):
      scheduleHold(at: at)
    case .none:
      break
    }
  }

  /// Replaces the text in place: no focus, no keyboard, the caret clamped where it was.
  func applyRemoteText(_ next: String) {
    shared.quiet = true
    defer { shared.quiet = false }
    let kept = min(caret, next.utf16.count)
    text = next
    caret = kept
    shared.cancelPush?()
    shared.cancelPush = nil
    if shared.cache.textDirty {
      shared.cache.textDirty = false
      saveSharedCache()
    }
  }
}
