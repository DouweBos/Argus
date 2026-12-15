import ArgusCore
import Testing

private typealias Sync = ComposerDraftSync

/// The same cases as `packages/client-core/src/composerDraftSync.test.ts`.
@Suite("Shared draft text")
struct ComposerDraftSyncTextTests {
  @Test("applies a remote change when the user is idle")
  func appliesWhenIdle() {
    let s = Sync.noteLocalTyping(Sync.initialTextState(rev: 1), now: 1000)
    let (state, decision) = Sync.receiveRemoteText(
      s, remote: ("remote", 2), localText: "local", now: 1000 + Sync.holdMs)
    #expect(decision == .apply("remote"))
    #expect(state.rev == 2)
  }

  @Test("ignores an older revision and a change it already shows")
  func ignoresOldAndSame() {
    let s = Sync.initialTextState(rev: 3)
    #expect(Sync.receiveRemoteText(s, remote: ("x", 3), localText: "y", now: 0).decision == .ignore)
    let same = Sync.receiveRemoteText(s, remote: ("y", 4), localText: "y", now: 0)
    #expect(same.decision == .ignore)
    #expect(same.state.rev == 4)
  }

  @Test("holds a remote change while the user types, then applies it if nothing changed here")
  func holdsThenApplies() {
    let typing = Sync.noteLocalTyping(Sync.initialTextState(rev: 1), now: 1000)
    let held = Sync.receiveRemoteText(typing, remote: ("remote", 2), localText: "local", now: 1500)
    #expect(held.decision == .hold(at: 1000 + Sync.holdMs))
    let early = Sync.resolveHeldText(held.state, localText: "local", now: 2000)
    #expect(early.decision == .wait(at: 1000 + Sync.holdMs))
    let idle = Sync.resolveHeldText(held.state, localText: "local", now: 1000 + Sync.holdMs)
    #expect(idle.decision == .apply("remote"))
    #expect(idle.state.rev == 2)
    #expect(idle.state.held == nil)
  }

  @Test("lets the local text win when it changed while held")
  func localWins() {
    let typing = Sync.noteLocalTyping(Sync.initialTextState(rev: 1), now: 1000)
    let held = Sync.receiveRemoteText(typing, remote: ("remote", 2), localText: "local", now: 1500).state
    let more = Sync.noteLocalTyping(held, now: 1800)
    #expect(Sync.resolveHeldText(more, localText: "local!", now: 1800 + Sync.holdMs).decision == .push("local!"))
  }

  @Test("keeps the text a hold began with across a second remote change")
  func secondChangeKeepsHoldBase() {
    let typing = Sync.noteLocalTyping(Sync.initialTextState(rev: 1), now: 1000)
    let first = Sync.receiveRemoteText(typing, remote: ("a", 2), localText: "l", now: 1100)
    let second = Sync.receiveRemoteText(first.state, remote: ("b", 3), localText: "l", now: 1200)
    #expect(second.state.held == Sync.Held(text: "b", rev: 3, localAtHold: "l"))
    #expect(Sync.resolveHeldText(second.state, localText: "l", now: 5000).decision == .apply("b"))
  }

  @Test("drops a held change that this client's own later write overtook")
  func pushDropsOvertakenHold() {
    let typing = Sync.noteLocalTyping(Sync.initialTextState(rev: 1), now: 1000)
    let held = Sync.receiveRemoteText(typing, remote: ("remote", 2), localText: "l", now: 1100)
    let pushed = Sync.notePushed(held.state, rev: 3)
    #expect(pushed.held == nil)
    #expect(Sync.resolveHeldText(pushed, localText: "l!", now: 5000).decision == .none)
    #expect(Sync.notePushed(held.state, rev: 1).held != nil)
  }

  @Test("never moves the revision backwards on a push answer")
  func pushNeverRewinds() {
    #expect(Sync.notePushed(Sync.initialTextState(rev: 5), rev: 4).rev == 5)
    #expect(Sync.notePushed(Sync.initialTextState(rev: 5), rev: 7).rev == 7)
  }
}

@Suite("Shared draft load")
struct ComposerDraftSyncLoadTests {
  private struct Img: Equatable {
    var id: String
    var edits = ""
  }

  private func merge(host: (String, [Img], [String]), local: Sync.LocalDraft<Img, String>) -> Sync.Merged<Img, String> {
    Sync.mergeDraftOnLoad(host: (host.0, host.1, host.2), local: local, id: \.id)
  }

  @Test("takes the host's draft when nothing was changed here")
  func takesHost() {
    let merged = merge(
      host: ("host", [Img(id: "a")], ["e"]),
      local: .init(text: "stale", images: [Img(id: "b")], syncedImageIds: ["b"]))
    #expect(merged.text == "host")
    #expect(merged.images == [Img(id: "a")])
    #expect(merged.elements == ["e"])
    #expect(merged.push.text == nil)
    #expect(merged.push.addImages.isEmpty)
    #expect(merged.push.removeImageIds.isEmpty)
    #expect(merged.push.editImageIds.isEmpty)
    #expect(merged.push.elements == nil)
  }

  @Test("pushes what an offline device wrote: its text, new images, removals and edits")
  func pushesOfflineEdits() {
    let merged = merge(
      host: ("host", [Img(id: "kept"), Img(id: "gone-here"), Img(id: "edited"), Img(id: "new-there")], []),
      local: .init(
        text: "offline words", textDirty: true,
        images: [Img(id: "kept"), Img(id: "edited", edits: "marks"), Img(id: "new-here")],
        syncedImageIds: ["kept", "gone-here", "edited"], dirtyEditIds: ["edited"]))
    #expect(merged.text == "offline words")
    #expect(
      merged.images == [Img(id: "kept"), Img(id: "edited", edits: "marks"), Img(id: "new-there"), Img(id: "new-here")])
    #expect(merged.push.text == "offline words")
    #expect(merged.push.addImages == [Img(id: "new-here")])
    #expect(merged.push.removeImageIds == ["gone-here"])
    #expect(merged.push.editImageIds == ["edited"])
  }

  @Test("drops an image removed on another device")
  func dropsRemovedElsewhere() {
    let merged = merge(host: ("", [], []), local: .init(images: [Img(id: "a")], syncedImageIds: ["a"]))
    #expect(merged.images.isEmpty)
    #expect(merged.push.addImages.isEmpty)
  }
}
