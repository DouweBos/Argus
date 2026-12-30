import ArgusCore
import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

/// The composer's side of spec/composites/shared-drafts.md, against `FakeComposerHost`'s draft.
@MainActor
@Suite("ComposerModel shared draft")
struct ComposerSharedDraftTests {
  private let host = FakeComposerHost()
  private let clock = ManualDraftClock()
  private let suite = "composer-shared-tests-\(UUID().uuidString)"
  private let drafts = DraftAttachments(
    directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))

  private var preferences: Preferences { Preferences(suiteName: suite) }

  private func model(
    starter: ComposerStarter? = nil, editor: (any ComposerEditor)? = nil
  ) -> ComposerModel {
    host.statusByAgent["a1"] = try! JSONDecoder().decode(
      RemoteAgentStatus.self, from: Data(#"{"agent_id":"a1","session_id":"s1","status":"idle"}"#.utf8))
    return ComposerModel(
      agentId: "a1", sessionId: "s1", host: host, starter: starter, style: .desktop, editor: editor,
      preferences: preferences, draftImages: drafts, draftClock: clock.clock)
  }

  private func wireImage(_ id: UUID = UUID(), edits: ImageEdits? = nil) -> ArgusProtocol.ComposerDraftImage {
    .init(
      id: id.draftId, data: RemoteImageAttachment.pixel.data, mediaType: "image/png", edits: edits?.wire)
  }

  private func change(
    _ kind: ArgusProtocol.ComposerDraftChangeKind, origin: String? = "other-device", text: String? = nil,
    rev: Int? = nil, images: [ArgusProtocol.ComposerDraftImage]? = nil, imageId: String? = nil
  ) -> ComposerDraftSignal {
    .change(
      .init(
        agentId: "a1", kind: kind, origin: origin, updatedAt: 1, text: text, textRev: rev, images: images,
        imageId: imageId))
  }

  private func type(_ composer: ComposerModel, _ text: String) {
    composer.text = text
    composer.caret = text.utf16.count
  }

  private func settle() async {
    for _ in 0..<20 { await Task.yield() }
  }

  private var textWrites: [String] {
    host.draftWrites.compactMap { if case .setText(let text) = $0.action { text } else { nil } }
  }

  // MARK: Opening

  @Test("opening an agent shows the draft another device saved: its text, images with their marks, and elements")
  func opensHostDraft() async throws {
    let imageId = UUID()
    let element = PickedElement(source: .browser, title: "button.save", context: "[ctx]", crop: .pixel, note: "bigger")
    host.draft = .init(
      agentId: "a1", text: "from the mac", textRev: 4, updatedAt: 1,
      images: [wireImage(imageId, edits: ImageEditorFixtures.everything)], pickedElements: [element.wire])
    let composer = model()
    await composer.load()
    #expect(composer.text == "from the mac")
    let image = try #require(composer.images.first)
    #expect(image.id == imageId)
    #expect(image.edits == ImageEditorFixtures.everything)
    #expect(composer.elements == [element])
    #expect(host.draftWrites.isEmpty)
    #expect(host.observesDrafts)
  }

  // MARK: Typing

  @Test("typing reaches the host 300 ms after the last keystroke, with this composer's origin and client")
  func debouncesTyping() async throws {
    let composer = model()
    await composer.load()
    type(composer, "hel")
    clock.advance(200)
    type(composer, "hello")
    clock.advance(299)
    await settle()
    #expect(textWrites.isEmpty)
    clock.advance(1)
    await settle()
    #expect(textWrites == ["hello"])
    let write = try #require(host.draftWrites.first)
    #expect(write.origin == composer.shared.origin)
    #expect(write.client == .mac)
    #expect(!composer.shared.cache.textDirty)
  }

  @Test("a change from another device while typing is held, then applied in place without moving the caret")
  func holdsThenAppliesInPlace() async throws {
    let editor = RecordingEditor()
    let composer = model(editor: editor)
    editor.composer = composer
    await composer.load()
    let focused = editor.focuses
    type(composer, "local")
    composer.caret = 2
    clock.advance(500)
    await settle()
    host.emitDraft(change(.text, text: "from the phone", rev: 5))
    #expect(composer.text == "local")
    clock.advance(1000)
    #expect(composer.text == "local")
    clock.advance(500)
    #expect(composer.text == "from the phone")
    #expect(composer.caret == 2)
    #expect(editor.focuses == focused)
    #expect(editor.replacements == 0)
    clock.advance(1000)
    await settle()
    #expect(!textWrites.contains("from the phone"))
  }

  @Test("an idle composer takes another device's text at once")
  func appliesWhenIdle() async {
    let composer = model()
    await composer.load()
    host.emitDraft(change(.text, text: "remote", rev: 1))
    #expect(composer.text == "remote")
    #expect(preferences.string(PreferenceKey.draft(agentId: "a1")) == "remote")
  }

  @Test("text typed here after a held change wins and is pushed once the user is idle")
  func localWinsOverHeld() async {
    let composer = model()
    await composer.load()
    type(composer, "local")
    clock.advance(100)
    host.emitDraft(change(.text, text: "remote", rev: 5))
    // The debounced push fails, so only the hold's resolution can send it.
    host.draftOffline = true
    type(composer, "local!")
    clock.advance(400)
    await settle()
    host.draftOffline = false
    clock.advance(1700)
    await settle()
    #expect(composer.text == "local!")
    #expect(textWrites == ["local!"])
    #expect(host.draft.text == "local!")
  }

  @Test("a composer's own change coming back is skipped")
  func skipsOwnEcho() async {
    let composer = model()
    await composer.load()
    host.emitDraft(change(.text, origin: composer.shared.origin, text: "echo", rev: 9))
    #expect(composer.text.isEmpty)
  }

  // MARK: Attachments

  @Test("another device adding or removing an image leaves the text being typed alone")
  func remoteImagesKeepText() async throws {
    let composer = model()
    await composer.load()
    type(composer, "half a thought")
    composer.caret = 4
    let id = UUID()
    host.emitDraft(change(.imagesAdded, images: [wireImage(id)]))
    #expect(composer.images.map(\.id) == [id])
    #expect(composer.text == "half a thought")
    #expect(composer.caret == 4)
    host.emitDraft(change(.imageRemoved, imageId: id.draftId))
    #expect(composer.images.isEmpty)
    #expect(composer.text == "half a thought")
    await settle()
    #expect(!host.draftWrites.contains { if case .addImages = $0.action { true } else { false } })
  }

  @Test("images, edits and elements go up at once")
  func pushesAttachmentsAtOnce() async throws {
    let composer = model()
    await composer.load()
    let image = try #require(ImageAttachments.pending(restoring: .pixel))
    composer.attach([image])
    await settle()
    #expect(host.draft.images.map(\.id) == [image.draftId])
    composer.setEdits(ImageEditorFixtures.everything, forImage: image.id)
    await settle()
    #expect(host.draft.images.first?.edits.map(ImageEdits.init(wire:)) == ImageEditorFixtures.everything)
    #expect(composer.shared.cache.dirtyEditIds.isEmpty)
    composer.attach(PickedElement(source: .device, title: "UIButton", context: "[ctx]", crop: nil))
    await settle()
    #expect(host.draft.pickedElements.map(\.title) == ["UIButton"])
    composer.removeImage(image.id)
    await settle()
    #expect(host.draft.images.isEmpty)
  }

  // MARK: Sending

  @Test("sending drops the pending push and leaves the clear to the host")
  func sendLeavesClearToHost() async {
    let composer = model()
    await composer.load()
    type(composer, "ship it")
    composer.submit()
    clock.advance(1000)
    await settle()
    #expect(host.sent.map(\.message) == ["ship it"])
    #expect(host.draftWrites.isEmpty)
    // The host's cleared echo doesn't wipe what was typed since.
    type(composer, "next")
    host.emitDraft(change(.cleared, origin: nil, rev: 3))
    #expect(composer.text == "next")
  }

  @Test("a send from another device clears text, images and elements here, not files")
  func remoteSendClears() async throws {
    let composer = model()
    await composer.load()
    type(composer, "draft")
    composer.attach([try #require(ImageAttachments.pending(restoring: .pixel))])
    composer.attach(PickedElement(source: .browser, title: "a", context: "c", crop: nil))
    composer.attachFiles([(name: "notes.pdf", size: 10, source: .bytes(Data()))])
    await settle()
    host.emitDraft(change(.cleared, origin: nil, rev: 7))
    #expect(composer.text.isEmpty)
    #expect(composer.images.isEmpty)
    #expect(composer.elements.isEmpty)
    #expect(composer.files.count == 1)
    #expect(composer.shared.sync.rev == 7)
    clock.advance(1000)
    await settle()
    #expect(textWrites.allSatisfy { $0 == "draft" })
  }

  @Test("attaching a file or a video writes nothing to the shared draft")
  func filesStayOutOfTheDraft() async {
    let composer = model()
    await composer.load()
    composer.attachFiles([(name: "notes.pdf", size: 10, source: .bytes(Data())), (name: "demo.mp4", size: 10, source: .bytes(Data()))])
    await settle()
    clock.advance(1000)
    await settle()
    #expect(composer.files.count == 2)
    #expect(host.draftWrites.isEmpty)
  }

  @Test("a local /command clears the shared draft itself, since nothing is sent")
  func localCommandClears() async {
    let composer = model()
    await composer.load()
    type(composer, "/plan")
    clock.advance(300)
    await settle()
    composer.submit()
    await settle()
    #expect(host.draftWrites.contains { if case .clear = $0.action { true } else { false } })
    #expect(host.draft.text.isEmpty)
  }

  @Test("redirecting the message to start another agent clears this agent's shared draft")
  func redirectClears() async {
    let composer = model()
    await composer.load()
    type(composer, "try this elsewhere")
    composer.submit(redirect: ComposerStarter(defaultMode: "auto") { _ in true })
    await settle()
    #expect(host.draftWrites.contains { if case .clear = $0.action { true } else { false } })
    #expect(host.sent.isEmpty)
  }

  // MARK: Offline

  @Test("edits made offline are pushed on reconnect: text last-writer-wins, images merged by id")
  func reconnectPushesOfflineEdits() async throws {
    let composer = model()
    await composer.load()
    host.draftOffline = true
    type(composer, "written on the train")
    let mine = try #require(ImageAttachments.pending(restoring: .pixel))
    composer.attach([mine])
    clock.advance(300)
    await settle()
    #expect(composer.shared.cache.textDirty)
    // Meanwhile another device attached one of its own.
    let theirs = UUID()
    host.draft.images = [wireImage(theirs)]
    host.draftOffline = false
    host.emitDraft(.reconnected)
    await settle()
    #expect(host.draft.text == "written on the train")
    #expect(Set(host.draft.images.map(\.id)) == [theirs.draftId, mine.draftId])
    #expect(Set(composer.images.map(\.id)) == [theirs, mine.id])
    #expect(!composer.shared.cache.textDirty)
  }

  @Test("a draft kept on the device survives a reopen and is merged, not replaced")
  func reopenKeepsDirtyText() async {
    host.draftOffline = true
    let first = model()
    await first.load()
    type(first, "unsent")
    clock.advance(300)
    await settle()
    host.draftOffline = false
    let second = model()
    await second.load()
    #expect(second.text == "unsent")
    #expect(host.draft.text == "unsent")
  }

  // MARK: Staying local

  @Test("the start composer keeps its draft on the device")
  func starterStaysLocal() async {
    let composer = model(starter: ComposerStarter(defaultMode: "auto") { _ in true })
    await composer.load()
    type(composer, "a new agent")
    clock.advance(1000)
    await settle()
    #expect(host.draftAttempts == 0)
    #expect(!host.observesDrafts)
  }

  @Test("a host without shared drafts leaves the composer local, quietly")
  func olderHostStaysLocal() async {
    host.draftUnsupported = true
    let composer = model()
    await composer.load()
    type(composer, "still works")
    clock.advance(1000)
    await settle()
    #expect(host.draftAttempts == 1)
    #expect(preferences.string(PreferenceKey.draft(agentId: "a1")) == "still works")
    composer.submit()
    await settle()
    #expect(host.sent.map(\.message) == ["still works"])
  }
}

/// Timers that fire only when the test moves time on.
@MainActor
final class ManualDraftClock {
  private(set) var now: Double = 1_000_000
  private var timers: [(id: Int, at: Double, action: @MainActor () -> Void)] = []
  private var nextId = 0

  var clock: SharedDraftClock {
    SharedDraftClock(
      now: { [unowned self] in now },
      after: { [unowned self] ms, action in
        nextId += 1
        let id = nextId
        timers.append((id, now + ms, action))
        return { [weak self] in self?.timers.removeAll { $0.id == id } }
      })
  }

  func advance(_ ms: Double) {
    let end = now + ms
    while let next = timers.filter({ $0.at <= end }).min(by: { $0.at < $1.at }) {
      timers.removeAll { $0.id == next.id }
      now = max(now, next.at)
      next.action()
    }
    now = end
  }
}

@MainActor
private final class RecordingEditor: ComposerEditor {
  weak var composer: ComposerModel?
  var replacements = 0
  var focuses = 0
  var caret: Int { composer?.caret ?? 0 }

  func replace(with text: String, caret: Int?) {
    replacements += 1
    composer?.text = text
    composer?.caret = caret ?? text.utf16.count
  }

  func reset() { composer?.text = "" }
  func restore(_ text: String) { composer?.text = text }
  func focus() { focuses += 1 }
}
