import Foundation

/// The rules a composer follows to share its draft through the host
/// (spec/composites/shared-drafts.md); a port of `packages/client-core/src/composerDraftSync.ts`,
/// same names and cases. Times are epoch milliseconds.
public enum ComposerDraftSync {
  /// A remote text change waits this long after the last local keystroke.
  public static let holdMs: Double = 2000
  /// Local typing reaches the host this long after the last keystroke.
  public static let pushDebounceMs: Double = 300

  public struct Held: Equatable, Sendable {
    public var text: String
    public var rev: Int
    /// The local text when the hold began.
    public var localAtHold: String

    public init(text: String, rev: Int, localAtHold: String) {
      self.text = text
      self.rev = rev
      self.localAtHold = localAtHold
    }
  }

  public struct TextState: Equatable, Sendable {
    /// The host's text revision this client last applied or wrote.
    public var rev: Int
    /// Epoch ms of the last local keystroke; 0 for none.
    public var lastTypedAt: Double
    /// A remote text held while the user types, and the local text when it came.
    public var held: Held?

    public init(rev: Int = 0, lastTypedAt: Double = 0, held: Held? = nil) {
      self.rev = rev
      self.lastTypedAt = lastTypedAt
      self.held = held
    }
  }

  public enum RemoteTextDecision: Equatable, Sendable {
    /// Show the text in place, keeping focus and caret.
    case apply(String)
    /// Wait until the user is idle, then call `resolveHeldText`.
    case hold(at: Double)
    /// Older than what this client has, or already shown.
    case ignore
  }

  public enum HeldTextDecision: Equatable, Sendable {
    case apply(String)
    case none
    /// The local text changed since the hold: it wins and goes to the host.
    case push(String)
    /// Still typing: check again at `at`.
    case wait(at: Double)
  }

  public static func initialTextState(rev: Int = 0) -> TextState { TextState(rev: rev) }

  public static func noteLocalTyping(_ s: TextState, now: Double) -> TextState {
    var s = s
    s.lastTypedAt = now
    return s
  }

  /// The local user typed within the hold window.
  public static func isTyping(_ s: TextState, now: Double) -> Bool {
    s.lastTypedAt > 0 && now - s.lastTypedAt < holdMs
  }

  /// A `text` change from another client arrived.
  public static func receiveRemoteText(
    _ s: TextState, remote: (text: String, rev: Int), localText: String, now: Double
  ) -> (state: TextState, decision: RemoteTextDecision) {
    if remote.rev <= s.rev { return (s, .ignore) }
    var next = s
    if remote.text == localText {
      next.rev = remote.rev
      next.held = nil
      return (next, .ignore)
    }
    if isTyping(s, now: now) {
      // A second change while held replaces the first, keeping the text the hold began with.
      next.held = Held(text: remote.text, rev: remote.rev, localAtHold: s.held?.localAtHold ?? localText)
      return (next, .hold(at: s.lastTypedAt + holdMs))
    }
    next.rev = remote.rev
    next.held = nil
    return (next, .apply(remote.text))
  }

  /// The hold timer fired.
  public static func resolveHeldText(
    _ s: TextState, localText: String, now: Double
  ) -> (state: TextState, decision: HeldTextDecision) {
    guard let held = s.held else { return (s, .none) }
    if isTyping(s, now: now) { return (s, .wait(at: s.lastTypedAt + holdMs)) }
    var next = s
    next.rev = max(s.rev, held.rev)
    next.held = nil
    return localText != held.localAtHold ? (next, .push(localText)) : (next, .apply(held.text))
  }

  /// The host answered a text write with its revision; a held text that write overtook is dropped.
  public static func notePushed(_ s: TextState, rev: Int) -> TextState {
    var s = s
    if let held = s.held, held.rev <= rev { s.held = nil }
    s.rev = max(s.rev, rev)
    return s
  }

  public struct LocalDraft<I, E> {
    public var text: String
    /// Typed here since the last push the host answered.
    public var textDirty: Bool
    public var images: [I]
    /// Ids this device last saw on the host.
    public var syncedImageIds: [String]
    /// Ids whose edits changed here since the last push.
    public var dirtyEditIds: [String]
    public var elements: [E]
    public var elementsDirty: Bool

    public init(
      text: String = "", textDirty: Bool = false, images: [I] = [], syncedImageIds: [String] = [],
      dirtyEditIds: [String] = [], elements: [E] = [], elementsDirty: Bool = false
    ) {
      self.text = text
      self.textDirty = textDirty
      self.images = images
      self.syncedImageIds = syncedImageIds
      self.dirtyEditIds = dirtyEditIds
      self.elements = elements
      self.elementsDirty = elementsDirty
    }
  }

  public struct Push<I, E> {
    public var text: String?
    public var addImages: [I]
    public var removeImageIds: [String]
    public var editImageIds: [String]
    public var elements: [E]?
  }

  public struct Merged<I, E> {
    public var text: String
    public var images: [I]
    public var elements: [E]
    public var push: Push<I, E>
  }

  /// Opening the composer, or reconnecting: the host's draft against the copy
  /// this device kept. Text: local edits not yet pushed win (last writer), else
  /// the host's. Images merge by id: the host's set, plus what was attached here
  /// and never reached it, minus what was removed here; an id this device saw on
  /// the host that is gone there was removed elsewhere, so it goes here too.
  public static func mergeDraftOnLoad<I, E>(
    host: (text: String, images: [I], elements: [E]), local: LocalDraft<I, E>, id: (I) -> String
  ) -> Merged<I, E> {
    let synced = Set(local.syncedImageIds)
    let localIds = Set(local.images.map(id))
    let hostIds = Set(host.images.map(id))
    let removeImageIds = host.images.map(id).filter { synced.contains($0) && !localIds.contains($0) }
    let removed = Set(removeImageIds)
    let addImages = local.images.filter { !hostIds.contains(id($0)) && !synced.contains(id($0)) }
    let kept = host.images.filter { !removed.contains(id($0)) }.map { image in
      local.dirtyEditIds.contains(id(image)) ? local.images.first { id($0) == id(image) } ?? image : image
    }
    let editImageIds = local.dirtyEditIds.filter { hostIds.contains($0) && !removed.contains($0) }
    return Merged(
      text: local.textDirty ? local.text : host.text,
      images: kept + addImages,
      elements: local.elementsDirty ? local.elements : host.elements,
      push: Push(
        text: local.textDirty && local.text != host.text ? local.text : nil,
        addImages: addImages, removeImageIds: removeImageIds, editImageIds: editImageIds,
        elements: local.elementsDirty ? local.elements : nil))
  }
}
