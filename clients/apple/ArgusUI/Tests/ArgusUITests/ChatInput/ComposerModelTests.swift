import ArgusCore
import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@MainActor
@Suite("ComposerModel")
struct ComposerModelTests {
  private let host = FakeComposerHost()
  private let suite = "composer-tests-\(UUID().uuidString)"
  private let drafts = DraftAttachments(
    directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))

  private var preferences: Preferences { Preferences(suiteName: suite) }

  private func model(
    status: RemoteAgentState? = .idle, starter: ComposerStarter? = nil, style: ComposerModel.Style = .desktop,
    editor: (any ComposerEditor)? = nil
  ) -> ComposerModel {
    if let status { host.statusByAgent["a1"] = .fake(status) }
    return ComposerModel(
      agentId: "a1", sessionId: "s1", host: host, starter: starter, style: style, editor: editor,
      preferences: preferences, draftImages: drafts)
  }

  @Test("an idle agent is sent the message; the draft clears")
  func send() async {
    let composer = model()
    composer.text = "  fix the build  "
    composer.submit()
    await settle()
    #expect(host.sent.map(\.message) == ["fix the build"])
    #expect(host.queued.isEmpty)
    #expect(composer.text.isEmpty)
    #expect(preferences.string(PreferenceKey.draft(agentId: "a1")) == nil)
  }

  @Test("a running agent is sent the message mid-turn")
  func sendWhileRunning() async {
    let composer = model(status: .running)
    composer.text = "next"
    composer.submit()
    await settle()
    #expect(host.sent.map(\.message) == ["next"])
    #expect(host.queued.isEmpty)
  }

  @Test("⌥Return queues after a running turn; idle, it just sends")
  func sendAfterTurn() async {
    let composer = model(status: .running)
    composer.text = "later"
    #expect(composer.handle(.optionReturn))
    await settle()
    #expect(host.queued.map(\.message) == ["later"])
    #expect(host.sent.isEmpty)

    let idle = model()
    idle.text = "now"
    idle.submit(afterTurn: true)
    await settle()
    #expect(host.sent.map(\.message) == ["now"])
  }

  @Test("images alone send as \"(see attached images)\"; links ride one message")
  func imagesAndLinks() async throws {
    let composer = model()
    let image = try #require(ImageAttachments.pending(restoring: .pixel))
    composer.attach([image])
    composer.toggleLink("/repos/other")
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    // The bubble shows the whole body so the transcript can draw the link as a chip.
    #expect(sent.displayText == nil)
    #expect(sent.message == LinkedProjects.buildPreamble(paths: ["/repos/other"], message: "(see attached images)"))
    #expect(sent.images.count == 1)
    #expect(composer.linkedProjects.isEmpty)
    #expect(composer.images.isEmpty)
    #expect(preferences.decode(PreferenceKey.linkedProjects(agentId: "a1"), as: [String].self) == nil)
  }

  @Test("files send as mentions of where the host saved them, and the chips clear")
  func filesSendAsMentions() async throws {
    let composer = model()
    composer.text = "read these"
    composer.attachFiles([("spec.pdf", 10, .bytes(Data())), ("my notes.txt", 4, .bytes(Data()))])
    await settle()
    #expect(composer.files.allSatisfy { !$0.isUploading })
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    #expect(
      sent.message
        == "read these\n\nAttached files: @.argus/attachments/x/spec.pdf @.argus/attachments/x/my\\ notes.txt")
    #expect(composer.files.isEmpty)
  }

  @Test("a file that fails to upload drops its chip; a send waits while one uploads")
  func fileUploads() async {
    let composer = model()
    host.failingAttachments = ["broken.bin"]
    composer.attachFiles([("broken.bin", 1, .bytes(Data()))])
    await settle()
    #expect(composer.files.isEmpty)

    host.holdsAttachments = true
    composer.attachFiles([("slow.zip", 1, .bytes(Data()))])
    await settle()
    #expect(composer.hasContent)
    #expect(!composer.canSend())
    composer.submit()
    await settle()
    #expect(host.sent.isEmpty)
    host.attachmentGate?.resume()
    await settle()
    #expect(composer.canSend())
  }

  private func temporaryFile(_ name: String, _ data: Data) throws -> URL {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let url = folder.appendingPathComponent(name)
    try data.write(to: url)
    return url
  }

  nonisolated private static let preview = VideoPreview(frame: Data([1]), duration: 7)

  @Test("a mixed drop splits in one go: images as thumbnails, a video with its frame, the rest as files; the text is untouched")
  func droppedFilesBecomeChips() async throws {
    let composer = model()
    composer.readVideoPreview = { _, name in name.hasSuffix(".mp4") ? Self.preview : nil }
    var affordances: [ChatInputAffordance] = []
    composer.onAffordance = { affordances.append($0) }
    let png = try temporaryFile("shot.png", Data(base64Encoded: RemoteImageAttachment.pixel.data)!)
    let pdf = try temporaryFile("spec.pdf", Data("%PDF".utf8))
    let video = try temporaryFile("demo.mp4", Data([0]))
    composer.receive(.files([png, pdf, video], pasted: false))
    await settle()
    #expect(composer.text.isEmpty)
    #expect(composer.images.count == 1)
    #expect(composer.files.map(\.name) == ["spec.pdf", "demo.mp4"])
    #expect(composer.files.first { $0.name == "demo.mp4" }?.video == Self.preview)
    #expect(composer.files.first { $0.name == "spec.pdf" }?.video == nil)
    #expect(affordances == [.imageDrop, .fileDrop, .videoAttach])
  }

  @Test("files pasted from Finder attach as chips, never as text")
  func pastedFilesBecomeChips() async throws {
    let composer = model()
    var affordances: [ChatInputAffordance] = []
    composer.onAffordance = { affordances.append($0) }
    let pdf = try temporaryFile("notes.pdf", Data("%PDF".utf8))
    composer.receive(.files([pdf], pasted: true))
    await settle()
    #expect(composer.text.isEmpty)
    #expect(composer.files.map(\.name) == ["notes.pdf"])
    #expect(affordances == [.filePaste])
  }

  @Test("a video whose frame can't be read stays a file chip")
  func videoWithoutFrame() async {
    let composer = model()
    composer.readVideoPreview = { _, _ in nil }
    composer.attachFiles([("broken.mov", 1, .bytes(Data()))])
    await settle()
    #expect(composer.files.count == 1)
    #expect(composer.files[0].video == nil)
  }

  @Test("a video goes as a path like any file, never as an image")
  func videoSendsAsPath() async throws {
    let composer = model()
    composer.readVideoPreview = { _, _ in Self.preview }
    composer.attachFiles([("demo.mp4", 1, .bytes(Data()))])
    await settle()
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    #expect(sent.message == "Attached file: @.argus/attachments/x/demo.mp4")
    #expect(sent.images.isEmpty)
  }

  @Test("a video thumbnail opens the image viewer on the uploaded path")
  func openVideo() async throws {
    let composer = model()
    composer.readVideoPreview = { _, _ in Self.preview }
    var affordances: [ChatInputAffordance] = []
    composer.onAffordance = { affordances.append($0) }
    composer.attachFiles([("demo.mp4", 1, .bytes(Data()))])
    await settle()
    let viewer = ImageViewerState()
    composer.openVideo(try #require(composer.files.first), in: viewer)
    #expect(viewer.file == ViewerFile(sessionId: "s1", path: ".argus/attachments/x/demo.mp4", kind: .video))
    #expect(affordances.last == .videoOpened)
  }

  @Test("bytes that aren't a video give no frame")
  func unreadableVideo() async {
    #expect(await VideoPreview.read(from: .bytes(Data("nope".utf8)), name: "x.mp4") == nil)
  }

  @Test("a duration reads m:ss, h:mm:ss past an hour")
  func videoDurationLabel() {
    #expect(VideoPreview.durationLabel(7.2) == "0:07")
    #expect(VideoPreview.durationLabel(83) == "1:23")
    #expect(VideoPreview.durationLabel(3723) == "1:02:03")
    #expect(VideoPreview.durationLabel(.nan) == "0:00")
    #expect(VideoPreview.isVideo("A.MOV") && VideoPreview.isVideo("b.m4v") && !VideoPreview.isVideo("c.mkv"))
  }

  @Test("a picked element sends its context and crop; the bubble shows a chip instead")
  func pickedElement() async throws {
    let composer = model()
    composer.attach(PickedElement(source: .browser, title: "button.save", context: "[ctx]", crop: .pixel))
    #expect(composer.hasContent)
    composer.text = "make this red"
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    #expect(sent.message == "make this red\n\n[ctx]")
    #expect(sent.displayText == "make this red\n\n[Element: button.save]")
    #expect(sent.images.count == 1)
    #expect(composer.elements.isEmpty)
  }

  @Test("picked elements ride the saved draft until the message is sent")
  func pickedElementDraft() async {
    let element = PickedElement(source: .browser, title: "button.save", context: "[ctx]", crop: .pixel)
    let composer = model()
    composer.attach(element)
    let reopened = model()
    await reopened.load()
    #expect(reopened.elements == [element])
    reopened.removeElement(element.id)
    let emptied = model()
    await emptied.load()
    #expect(emptied.elements.isEmpty)
    emptied.attach(element)
    emptied.text = "make this red"
    emptied.submit()
    await settle()
    let afterSend = model()
    await afterSend.load()
    #expect(afterSend.elements.isEmpty)
  }

  @Test("an element's note rides the draft and goes out beside its context")
  func pickedElementNote() async throws {
    let element = PickedElement(source: .browser, title: "button.save", context: "[ctx]", crop: nil)
    let composer = model()
    var affordances: [ChatInputAffordance] = []
    composer.onAffordance = { affordances.append($0) }
    composer.attach(element)
    composer.setNote("  make it red ", forElement: element.id)
    let reopened = model()
    await reopened.load()
    #expect(reopened.elements.first?.note == "  make it red ")
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    #expect(sent.message == "(see the picked element)\n\n[ctx]\nNote: make it red")
    #expect(sent.displayText == "[Element: button.save — make it red]")
    #expect(affordances == [.pickedElementsNoted])
  }

  @Test("an image's edits ride the draft, are drawn in on send and their notes go out numbered")
  func annotatedImage() async throws {
    let composer = model()
    var affordances: [ChatInputAffordance] = []
    composer.onAffordance = { affordances.append($0) }
    composer.attach([try #require(ImageAttachments.pending(restoring: .pixel))])
    let marks = [
      ImageMark(kind: .pin, x: 0.5, y: 0.5, note: "too tight"), ImageMark(kind: .box, x: 0, y: 0, width: 1, height: 1),
    ]
    composer.setEdits(ImageEdits(marks: marks), forImage: try #require(composer.images.first?.id))
    let reopened = model()
    await reopened.load()
    #expect(reopened.images.first?.edits.marks == marks)
    #expect(reopened.images.first?.attachment == .pixel)
    composer.text = "fix spacing"
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    #expect(
      sent.message == "fix spacing\n\n[Annotated image 1: the numbers below are drawn on it]\n1. Pin: too tight\n2. Box")
    #expect(sent.images.count == 1)
    #expect(sent.images.first != .pixel)
    #expect(affordances == [.imageAnnotated])
    let afterSend = model()
    await afterSend.load()
    #expect(afterSend.images.isEmpty)
  }

  @Test("a draft saved before the editor, a bare list of marks per image, still opens with its marks")
  func oldDraftMarks() async throws {
    let marks = [ImageMark(kind: .pin, x: 0.5, y: 0.5, note: "old")]
    drafts.save([RemoteImageAttachment.pixel], agentId: "a1")
    drafts.save([marks], agentId: "a1", kind: ImageMarks.draftKind)
    let composer = model()
    await composer.load()
    #expect(composer.images.first?.edits == ImageEdits(marks: marks))
  }

  @Test("marks the crop cut off send no notes; a crop or redaction alone sends none; the original never goes out")
  func croppedAndRedacted() async throws {
    let composer = model()
    var sent: [(ImageEdits, Bool)] = []
    ImageEditor.onSend = { sent.append(($0, $1)) }
    defer { ImageEditor.onSend = nil }
    composer.attach([
      try #require(ImageAttachments.pending(restoring: .pixel)),
      try #require(ImageAttachments.pending(restoring: .pixel)),
    ])
    let crop = CGRect(x: 0, y: 0, width: 0.5, height: 0.5)
    composer.setEdits(
      ImageEdits(
        crop: crop,
        marks: [
          ImageMark(kind: .pin, x: 0.9, y: 0.9, note: "cut off"), ImageMark(kind: .arrow, x: 0.1, y: 0.1, width: 0.2),
        ]), forImage: composer.images[0].id)
    composer.setEdits(ImageEdits(redactions: [CGRect(x: 0, y: 0, width: 1, height: 1)]), forImage: composer.images[1].id)
    composer.text = "look"
    composer.submit()
    await settle()
    let message = try #require(host.sent.first)
    #expect(message.message == "look\n\n[Annotated image 1: the numbers below are drawn on it]\n1. Arrow")
    #expect(message.images.count == 2)
    #expect(!message.images.contains(.pixel))
    // The hook is shared: other suites' sends may land in it too.
    #expect(sent.contains { $0.0.kinds == [.crop, .pin, .arrow] && !$0.1 })
    #expect(sent.contains { $0.0.kinds == [.redact] })
  }

  @Test("frames from one video ride one message, each labelled with its time; the labels survive a relaunch")
  func videoFrames() async throws {
    let composer = model()
    var affordances: [ChatInputAffordance] = []
    composer.onAffordance = { affordances.append($0) }
    var first = try #require(ImageAttachments.pending(restoring: .pixel))
    first.source = "recording.mp4 @ 0:07.3"
    first.edits.marks = [ImageMark(kind: .pin, x: 0.5, y: 0.5, note: "flicker")]
    var second = try #require(ImageAttachments.pending(restoring: .pixel))
    second.source = "recording.mp4 @ 0:12.0"
    composer.receive(.frames([first]))
    composer.receive(.frames([second]))
    let reopened = model()
    await reopened.load()
    #expect(reopened.images.map(\.source) == ["recording.mp4 @ 0:07.3", "recording.mp4 @ 0:12.0"])
    composer.submit()
    await settle()
    let sent = try #require(host.sent.first)
    #expect(
      sent.message == """
        (see attached images)

        [Annotated image 1, a frame of recording.mp4 @ 0:07.3: the numbers below are drawn on it]
        1. Pin: flicker

        [Image 2 is a frame of recording.mp4 @ 0:12.0]
        """)
    #expect(sent.images.count == 2)
    #expect(affordances == [.imageAnnotated])
  }

  @Test("/plan toggles plan mode and /model sets or opens the picker, never reaching the CLI")
  func localCommands() async {
    let composer = model()
    composer.text = "/plan"
    composer.submit()
    composer.text = "/model opus"
    composer.submit()
    composer.text = "/model"
    composer.submit()
    await settle()
    #expect(host.modes == [.plan])
    #expect(host.models == ["opus"])
    #expect(composer.showingModelPicker)
    #expect(host.sent.isEmpty)
  }

  @Test("a local command with an image attached goes to the CLI as text")
  func localCommandWithImage() async throws {
    let composer = model()
    composer.attach([try #require(ImageAttachments.pending(restoring: .pixel))])
    composer.text = "/plan"
    composer.submit()
    await settle()
    #expect(host.sent.map(\.message) == ["/plan"])
    #expect(host.modes.isEmpty)
  }

  @Test("a stopped agent that can't resume refuses input, on the desktop and the phone")
  func stopped() async {
    let desk = model(status: .stopped)
    desk.text = "hello"
    desk.submit()
    let phone = model(status: .stopped, style: .phone)
    phone.text = "hello"
    phone.submit()
    await settle()
    #expect(!desk.isEnabled && !phone.isEnabled)
    #expect(desk.stopNotice?.canResume == false)
    #expect(host.sent.isEmpty && host.resumed.isEmpty)
  }

  @Test("a send to a resumable stopped agent resumes it first, then sends")
  func sendResumes() async {
    let composer = model(status: .error)
    host.resumable = true
    #expect(composer.isEnabled && composer.resumesOnSend)
    composer.text = "carry on"
    composer.submit()
    await settle()
    #expect(host.resumed.map(\.via) == [.send])
    #expect(host.sent.map(\.message) == ["carry on"])
    #expect(composer.text.isEmpty)
  }

  @Test("a refused resume keeps the draft and says why")
  func resumeRefused() async {
    let composer = model(status: .error)
    host.resumable = true
    host.resumeError = "The disk is still full. Free up some space, then resume."
    composer.text = "carry on"
    composer.submit()
    await settle()
    #expect(host.sent.isEmpty)
    #expect(composer.text == "carry on")
    #expect(composer.resumeError == "The disk is still full. Free up some space, then resume.")
  }

  @Test("a host that resumes in a new agent hands it to the view")
  func resumedElsewhere() async {
    let composer = model(status: .error)
    host.resumable = true
    host.resumesAs = "a2"
    var opened: [String] = []
    composer.onResumedAs = { opened.append($0.agentId) }
    await composer.resume(via: .button)
    #expect(opened == ["a2"])
  }

  @Test("side questions need a conversation: not before the first message, nor in a start composer")
  func hasConversation() {
    let composer = model()
    #expect(!composer.hasConversation)
    host.messagesByAgent["a1"] = [RemoteMessage(id: "m1", role: .user, textBlocks: ["go"], toolCalls: [])]
    #expect(composer.hasConversation)
    #expect(!model(status: nil, starter: ComposerStarter(defaultMode: "auto") { _ in true }).hasConversation)
  }

  @Test("the draft's text, images and links come back on load")
  func draftRestore() async throws {
    let first = model()
    first.text = "half a thought"
    first.attach([try #require(ImageAttachments.pending(restoring: .pixel))])
    first.toggleLink("/repos/other")

    let second = model()
    await second.load()
    #expect(second.text == "half a thought")
    #expect(second.caret == "half a thought".utf16.count)
    #expect(second.images.map(\.attachment) == [.pixel])
    #expect(second.linkedProjects == ["/repos/other"])
    #expect(host.loadedCapabilities == ["a1"])
  }

  @Test("a start composer keeps its picks and hands them to the agent it starts")
  func starter() async {
    var started: [ComposerStart] = []
    let starter = ComposerStarter(defaultMode: "auto") { request in
      started.append(request)
      return true
    }
    let composer = model(status: nil, starter: starter)
    composer.setPermissionMode(.plan)
    composer.text = "/model sonnet"
    composer.submit()
    composer.text = "build it"
    composer.submit()
    await settle()
    #expect(host.modes.isEmpty)
    #expect(host.models.isEmpty)
    #expect(started.map(\.message) == ["build it"])
    #expect(started.first?.permissionMode == .plan)
    #expect(started.first?.model == "sonnet")
    #expect(composer.text.isEmpty)
    #expect(composer.permissionMode == .auto)
  }

  @Test("a redirect that needs text won't start from images alone")
  func redirectNeedsText() async throws {
    let redirect = ComposerStarter(defaultMode: "auto", needsText: true) { _ in true }
    let composer = model()
    composer.attach([try #require(ImageAttachments.pending(restoring: .pixel))])
    #expect(composer.canSend())
    #expect(!composer.canSend(redirect: redirect))
  }

  @Test("a redirect that isn't ready won't start; one that needs no content starts empty")
  func redirectReadiness() async {
    var started: [ComposerStart] = []
    let starter = ComposerStarter(defaultMode: "auto") { _ in true }
    let composer = model(status: nil, starter: starter)
    composer.text = "fix it"
    #expect(!composer.canSend(redirect: ComposerStarter(defaultMode: "auto", ready: false) { _ in true }))
    composer.text = ""
    let issues = ComposerStarter(defaultMode: "auto", needsContent: false) { request in
      started.append(request)
      return true
    }
    #expect(composer.canSend(redirect: issues))
    composer.submit(redirect: issues)
    await settle()
    #expect(started.map(\.message) == [""])
  }

  @Test("a runner's declared models replace the reported ones, hide effort, and ride the start")
  func runner() async {
    var started: [ComposerStart] = []
    let starter = ComposerStarter(defaultMode: "auto") { request in
      started.append(request)
      return true
    }
    let composer = model(status: nil, starter: starter)
    let json = #"{"id":"gw","display_name":"Gateway","is_custom":true,"models":[{"value":"m1","display_name":"M1"}]}"#
    let gateway = try? JSONDecoder().decode(RemoteRunner.self, from: Data(json.utf8))
    composer.setModel("opus")
    composer.setRunner(gateway)
    #expect(composer.models.map(\.value) == ["m1"])
    #expect(composer.modelLabel == "Default")
    #expect(composer.effortLevels.isEmpty)
    composer.text = "go"
    composer.submit()
    await settle()
    #expect(started.first?.runnerId == "gw")
    #expect(started.first?.model == nil)
  }

  @Test("compare slots: two to start, a new runner per added slot, a runner switch drops the model, below two ends it")
  func compareSlots() async throws {
    var started: [ComposerStart] = []
    let starter = ComposerStarter(defaultMode: "auto", offersCompare: true) { request in
      started.append(request)
      return true
    }
    host.runners = try ["claude-code", "codex", "gemini"].map { id in
      let json = #"{"id":"\#(id)","display_name":"\#(id)","is_custom":false,"models":[{"value":"\#(id)-m","display_name":"M"}]}"#
      return try JSONDecoder().decode(RemoteRunner.self, from: Data(json.utf8))
    }
    let composer = model(status: nil, starter: starter)
    #expect(composer.offersCompare && !composer.isComparing)
    composer.setRunner(host.runners[0])
    composer.beginCompare()
    #expect(composer.isComparing)
    #expect(composer.compareSlots.map(\.runnerId) == ["claude-code", "codex"])
    composer.addCompareSlot()
    #expect(composer.compareSlots.last?.runnerId == "gemini")
    composer.addCompareSlot()
    composer.addCompareSlot()
    #expect(composer.compareSlots.count == CompareSlot.maximum && !composer.canAddCompareSlot)
    let second = composer.compareSlots[1].id
    composer.setCompareSlot(second, runnerId: "codex", model: "codex-m")
    #expect(composer.compareSlots[1].model == "codex-m")
    composer.setCompareSlot(second, runnerId: "gemini")
    #expect(composer.compareSlots[1].model == nil)
    for slot in composer.compareSlots.dropFirst(2) { composer.removeCompareSlot(slot.id) }
    composer.text = "go"
    composer.submit()
    await settle()
    #expect(started.first?.compareSlots.map(\.runnerId) == ["claude-code", "gemini"])
    #expect(composer.compareSlots.isEmpty)
    composer.beginCompare()
    composer.removeCompareSlot(composer.compareSlots[0].id)
    #expect(composer.compareSlots.isEmpty && !composer.isComparing)
  }

  @Test("a start picks its account, which rides the start; other runners get no account section")
  func startAccount() async throws {
    var started: [ComposerStart] = []
    let starter = ComposerStarter(defaultMode: "auto") { request in
      started.append(request)
      return true
    }
    host.claudeAccounts = try ["work", "side"].map { id in
      let json = #"{"id":"\#(id)","label":"\#(id)","needs_reauth":false,"rate_limited":false,"account_type":"claudeai"}"#
      return try JSONDecoder().decode(RemoteClaudeAccount.self, from: Data(json.utf8))
    }
    let composer = model(status: nil, starter: starter)
    #expect(composer.offersAccounts)
    #expect(composer.accountId == ComposerModel.followDefaultAccount)
    composer.setAccount("side")
    #expect(composer.accountId == "side")
    composer.text = "go"
    composer.submit()
    await settle()
    #expect(started.first?.accountId == "side")
    // Sent once: the next start follows the session again.
    #expect(composer.accountId == ComposerModel.followDefaultAccount)

    let json = #"{"id":"gw","display_name":"Gateway","is_custom":true,"models":[]}"#
    composer.setRunner(try JSONDecoder().decode(RemoteRunner.self, from: Data(json.utf8)))
    #expect(!composer.offersAccounts)
  }

  @Test("before a conversation the default is a choice; after it, the account the agent runs on is ticked")
  func accountChoice() async throws {
    host.claudeAccounts = try ["work", "side"].map { id in
      let json = #"{"id":"\#(id)","label":"\#(id)","needs_reauth":false,"rate_limited":false,"account_type":"claudeai"}"#
      return try JSONDecoder().decode(RemoteClaudeAccount.self, from: Data(json.utf8))
    }
    host.activeClaudeAccountId = "work"
    let composer = model()
    #expect(composer.offersFollowDefault)
    #expect(composer.checkedAccountId == ComposerModel.followDefaultAccount)

    host.messagesByAgent["a1"] = [RemoteMessage(id: "m1", role: .user, textBlocks: ["go"], toolCalls: [])]
    host.statusByAgent["a1"]?.accountId = "side"
    #expect(!composer.offersFollowDefault)
    #expect(composer.checkedAccountId == "side")
    #expect(composer.accountHint("side") == nil)
    composer.setAccount("side")
    await settle()
    #expect(host.pins.isEmpty)

    composer.setAccount("work")
    await settle()
    #expect(host.pins["s1"] == "work")
    #expect(composer.checkedAccountId == "work")
    #expect(composer.accountHint("work") == "After this turn")
    #expect(composer.accountHint("side") == nil)
    host.statusByAgent["a1"]?.accountId = "work"
    #expect(composer.accountHint("work") == nil)
  }

  @Test("a project's signed-in default account is what following the default means")
  func projectDefaultAccount() throws {
    host.claudeAccounts = try [("work", "w@x.dev"), ("side", nil)].map { id, email in
      let mail = email.map { #","email":"\#($0)""# } ?? ""
      let json =
        #"{"id":"\#(id)","label":"\#(id)"\#(mail),"needs_reauth":false,"rate_limited":false,"account_type":"claudeai"}"#
      return try JSONDecoder().decode(RemoteClaudeAccount.self, from: Data(json.utf8))
    }
    host.activeClaudeAccountId = "side"
    host.repoRoots["s1"] = "/p"
    host.projects = try JSONDecoder().decode(
      [RemoteProject].self, from: Data(#"[{"repo_root":"/p","name":"p","claude_account_id":"work"}]"#.utf8))
    let composer = model(status: nil, starter: ComposerStarter(defaultMode: "auto") { _ in true })
    #expect(composer.followDefaultLabel == "Project default")
    #expect(composer.defaultAccountName == "work")
    #expect(composer.checkedAccountId == ComposerModel.followDefaultAccount)

    // Signed out: the host runs the computer's active account instead.
    host.projects = try JSONDecoder().decode(
      [RemoteProject].self, from: Data(#"[{"repo_root":"/p","name":"p","claude_account_id":"side"}]"#.utf8))
    #expect(composer.followDefaultLabel == "Follow computer default")
    #expect(composer.defaultAccountName == "side")
  }

  @Test("a start the account picker was never touched leaves the session's pin alone")
  func startWithoutAccount() async {
    var started: [ComposerStart] = []
    let composer = model(status: nil, starter: ComposerStarter(defaultMode: "auto") { request in
      started.append(request)
      return true
    })
    composer.text = "go"
    composer.submit()
    await settle()
    #expect(started.first?.accountId == nil)
  }

  @Test("a picked runner drops the starter's default model, which belongs to the default runner")
  func runnerDropsDefaultModel() {
    let starter = ComposerStarter(defaultMode: "auto", defaultModel: "opus") { _ in true }
    let composer = model(status: nil, starter: starter)
    #expect(composer.pickedModel == "opus")
    let json = #"{"id":"gemini","display_name":"Gemini CLI","is_custom":false,"models":[]}"#
    composer.setRunner(try? JSONDecoder().decode(RemoteRunner.self, from: Data(json.utf8)))
    #expect(composer.pickedModel == nil)
    composer.setRunner(nil)
    #expect(composer.pickedModel == "opus")
  }

  @Test("an @ at the caret opens the menu; picking a file inserts it through the editor")
  func mention() async {
    let editor = FakeEditor()
    let composer = model(editor: editor)
    editor.composer = composer
    host.files = ["src/app.swift", "README.md"]
    await composer.load()
    composer.text = "see @app"
    composer.caret = 8
    #expect(composer.mentionItems.map(\.display) == ["app.swift"])
    composer.acceptMention(composer.mentionItems[0])
    #expect(composer.text == "see @src/app.swift ")
    #expect(editor.replacements == 1)
  }

  @Test("teammates lead the @ menu and the placeholder, but never while browsing")
  func mentionTeammates() async {
    let editor = FakeEditor()
    let composer = model(editor: editor)
    editor.composer = composer
    host.files = ["src/app.swift"]
    host.teammates = GalleryFixtures.teammateModels
    host.mentionEntries = ["./": ["reviewer"]]
    await composer.load()
    #expect(composer.mentionPlaceholder == "Ask anything, @ for files and teammates, / for commands")
    composer.text = "ask @rev"
    composer.caret = 8
    #expect(composer.mentionItems.first?.teammate?.handle == "reviewer")
    composer.acceptMention(composer.mentionItems[0])
    #expect(composer.text == "ask @reviewer ")

    composer.text = "@./rev"
    composer.caret = 6
    await settle()
    #expect(composer.mentionItems.allSatisfy { $0.teammate == nil })
  }

  @Test("a chat with no session, like the Assistant's, still offers teammates")
  func mentionTeammatesWithoutSession() async {
    host.teammates = GalleryFixtures.teammateModels
    let composer = ComposerModel(
      agentId: "a1", sessionId: nil, host: host, style: .desktop, preferences: preferences, draftImages: drafts)
    await composer.load()
    composer.text = "@rev"
    composer.caret = 4
    #expect(composer.mentionItems.first?.teammate?.handle == "reviewer")
  }

  @Test("with no teammates the placeholder offers files alone")
  func mentionNoTeammates() async {
    let composer = model()
    await composer.load()
    #expect(composer.mentionPlaceholder == "Ask anything, @ for files, / for commands")
  }

  @Test("only the newest browse lookup lands")
  func browseRace() async {
    let composer = model()
    host.mentionDelay = { query in query == "src/" ? 20 : 0 }
    host.mentionEntries = ["src/": ["old.swift"], "lib/": ["new.swift"]]
    composer.text = "@src/"
    composer.caret = 5
    await settle()
    composer.text = "@lib/"
    composer.caret = 5
    try? await Task.sleep(for: .milliseconds(80))
    #expect(composer.mentionItems.map(\.display) == ["lib", "new.swift"])
  }

  @Test("Esc closes the menu until the text changes")
  func dismiss() {
    let composer = model()
    composer.text = "/"
    #expect(!composer.slashItems.isEmpty)
    #expect(composer.handle(.escape))
    #expect(composer.slashItems.isEmpty)
    composer.text = "/c"
    #expect(!composer.slashItems.isEmpty)
  }

  @Test("a simple composer opens neither the / nor the @ menu")
  func simple() async {
    let composer = model()
    host.files = ["src/app.swift"]
    await composer.load()
    composer.simple = true
    composer.text = "/"
    #expect(composer.slashItems.isEmpty)
    composer.text = "see @app"
    composer.caret = 8
    #expect(composer.mentionItems.isEmpty)
  }

  @Test("Return sends; ⇧Return passes through")
  func keys() async {
    let composer = model()
    composer.text = "go"
    #expect(!composer.handle(.returnKey(shift: true)))
    #expect(composer.handle(.returnKey(shift: false)))
    await settle()
    #expect(host.sent.map(\.message) == ["go"])
  }

  @Test("/usage-limits opens the limits panel without sending, and the next send closes it")
  func usageLimits() async {
    let composer = model()
    #expect(!composer.commands.contains { $0.name == "usage-limits" })
    host.usageLimits = ArgusProtocol.ClaudeUsageLimits(accounts: [
      .init(
        accountId: "a", label: "Work", status: .ok,
        windows: [.init(id: "five_hour", kind: .session, label: "Session", usedPercent: 40)], checkedAt: 1)
    ])
    #expect(composer.commands.contains { $0.name == "usage-limits" })
    composer.text = "/usage-limits"
    composer.submit()
    await settle()
    #expect(composer.showingUsageLimits)
    #expect(host.sent.isEmpty)
    #expect(composer.text.isEmpty)
    composer.text = "carry on"
    composer.submit()
    await settle()
    #expect(!composer.showingUsageLimits)
    #expect(host.sent.map(\.message) == ["carry on"])
  }

  @Test("/usage-limits goes to the agent when its runner has no limits")
  func usageLimitsUnoffered() async {
    let composer = model()
    composer.text = "/usage-limits"
    composer.submit()
    await settle()
    #expect(!composer.showingUsageLimits)
    #expect(host.sent.map(\.message) == ["/usage-limits"])
  }

  private func settle() async {
    for _ in 0..<10 { await Task.yield() }
  }
}

extension RemoteImageAttachment {
  /// A 1×1 PNG.
  static let pixel = RemoteImageAttachment(
    data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    mediaType: "image/png")
}

extension RemoteAgentStatus {
  fileprivate static func fake(_ state: RemoteAgentState) -> RemoteAgentStatus {
    let json = #"{"agent_id":"a1","session_id":"s1","status":"\#(state.rawValue)"}"#
    return try! JSONDecoder().decode(RemoteAgentStatus.self, from: Data(json.utf8))
  }
}

@MainActor
private final class FakeEditor: ComposerEditor {
  weak var composer: ComposerModel?
  var replacements = 0
  var caret: Int { composer?.caret ?? 0 }

  func replace(with text: String, caret: Int?) {
    replacements += 1
    composer?.text = text
    composer?.caret = caret ?? text.utf16.count
  }

  func reset() { composer?.text = "" }
  func restore(_ text: String) { composer?.text = text }
  func focus() {}
}

@MainActor
final class FakeComposerHost: ComposerHost {
  var runners: [RemoteRunner] = []
  struct Sent {
    let message: String
    let displayText: String?
    let images: [RemoteImageAttachment]
    var quote: RemoteMessageQuote? = nil
  }

  var statusByAgent: [String: RemoteAgentStatus] = [:]
  var capabilitiesByAgent: [String: RemoteAgentCapabilities] = [:]
  var startOptionsBySession: [String: RemoteAgentCapabilities] = [:]
  var followUpsByAgent: [String: [String]] = [:]
  var effortByAgent: [String: String] = [:]
  var claudeAccounts: [RemoteClaudeAccount]? = []
  var activeClaudeAccountId: String?
  var projects: [RemoteProject] = []
  var sessionsByRepo: [String: [RemoteSession]] = [:]
  var usageLimits: ArgusProtocol.ClaudeUsageLimits?

  var files: [String] = []
  var mentionEntries: [String: [String]] = [:]
  var mentionDelay: (String) -> Int = { _ in 0 }
  private(set) var sent: [Sent] = []
  private(set) var queued: [Sent] = []
  private(set) var modes: [RemotePermissionMode] = []
  private(set) var models: [String] = []
  private(set) var loadedCapabilities: [String] = []

  private(set) var pins: [String: String] = [:]
  func claudeAccountId(forSessionId id: String) -> String? { pins[id] }
  var repoRoots: [String: String] = [:]
  func repoRoot(forSessionId id: String) -> String? { repoRoots[id] }
  var messagesByAgent: [String: [RemoteMessage]] = [:]
  func visibleMessages(for key: String) -> [RemoteMessage] { messagesByAgent[key] ?? [] }
  func lastKnownModels(runnerId: String?) -> [RemoteModelInfo] {
    runners.first { $0.id == (runnerId ?? "claude-code") }?.reportedModels ?? []
  }

  func sendMessage(
    agentId: String, message: String, images: [RemoteImageAttachment], displayText: String?, isRetry: Bool,
    quote: RemoteMessageQuote?
  ) async {
    sent.append(Sent(message: message, displayText: displayText, images: images, quote: quote))
  }

  func queueMessage(
    agentId: String, message: String, images: [RemoteImageAttachment], displayText: String, quote: RemoteMessageQuote?
  ) async {
    queued.append(Sent(message: message, displayText: displayText, images: images, quote: quote))
  }

  var replyQuote: ReplyQuote?
  func replyQuote(agentId: String) -> RemoteMessageQuote? {
    replyQuote?.agentId == agentId ? replyQuote?.quote : nil
  }
  func clearReplyQuote(except agentId: String?) {
    if replyQuote?.agentId != agentId { replyQuote = nil }
  }

  var switchDefers = false
  var switchError: String?
  private(set) var switches: [(runnerId: String, model: String?)] = []
  func switchRunner(agentId: String, runnerId: String, model: String?) async throws -> Bool {
    switches.append((runnerId, model))
    if let switchError { throw ResumeError(message: switchError) }
    return switchDefers
  }

  func interrupt(agentId: String) async {}

  struct ResumeError: Error, LocalizedError {
    let message: String
    var errorDescription: String? { message }
  }
  var resumable = false
  var resumeError: String?
  var resumesAs: String?
  private(set) var resumed: [(agentId: String, via: AgentResumeVia)] = []
  func canResume(agentId: String) -> Bool { resumable }
  func resumeAgent(_ agentId: String, via: AgentResumeVia) async throws -> RemoteAgentStatus? {
    resumed.append((agentId, via))
    if let resumeError { throw ResumeError(message: resumeError) }
    let id = resumesAs ?? agentId
    statusByAgent[id] = try JSONDecoder().decode(
      RemoteAgentStatus.self, from: Data(#"{"agent_id":"\#(id)","session_id":"s1","status":"idle"}"#.utf8))
    return statusByAgent[id]
  }
  var pending: [RemoteToolCall] = []
  private(set) var decisions: [(toolUseId: String, decision: String)] = []
  func pendingCalls(agentKey: String, in messages: [RemoteMessage]) -> [RemoteToolCall] { pending }
  func respond(
    agentId: String, toolUseId: String, decision: String, message: String?, alwaysAllow: String?,
    fromNotification: Bool
  ) async {
    decisions.append((toolUseId, decision))
    pending.removeAll { $0.id == toolUseId }
  }
  func setModel(agentId: String, model: String) async { models.append(model) }
  func setPermissionMode(agentId: String, mode: RemotePermissionMode) async { modes.append(mode) }
  func setEffort(agentId: String, level: String?) async {}
  func setSessionClaudeAccount(sessionId: String, accountId: String?, agentId: String) async {
    pins[sessionId] = accountId
  }
  func loadCapabilities(agentId: String) async { loadedCapabilities.append(agentId) }
  func loadQueue(agentId: String) async {}
  func loadStartOptions(sessionId: String, runnerId: String?) async {}
  func loadSessions(repoRoot: String) async {}
  func refreshClaudeAccounts() async {}
  func loadUsageLimits(refresh: Bool) async {}
  func listFiles(sessionId: String) async -> [String] { files }
  var teammates: [ArgusProtocol.Teammate] = []
  func mentionableTeammates() async -> [ArgusProtocol.Teammate] { teammates }

  func resolveMentionPath(sessionId: String, query: String) async -> RemoteMentionPathResult? {
    let delay = mentionDelay(query)
    if delay > 0 { try? await Task.sleep(for: .milliseconds(delay)) }
    let names = mentionEntries[query] ?? []
    let json = #"{"resolved_path":"\#(query)","entries":["#
      + names.map { #"{"name":"\#($0)","is_dir":false}"# }.joined(separator: ",") + "]}"
    return try? JSONDecoder().decode(RemoteMentionPathResult.self, from: Data(json.utf8))
  }

  /// Names that fail to upload; the rest land under `.argus/attachments/x/`.
  var failingAttachments: Set<String> = []
  /// Held until released, to see a send wait on the upload.
  var attachmentGate: CheckedContinuation<Void, Never>?
  var holdsAttachments = false
  func hostPath(forAttachment name: String, size: Int, source: AttachmentSource, sessionId: String?) async -> String? {
    if holdsAttachments { await withCheckedContinuation { attachmentGate = $0 } }
    return failingAttachments.contains(name) ? nil : ".argus/attachments/x/\(name)"
  }

  // MARK: Shared draft

  /// The host's copy of agent a1's draft, as `agents.draft_*` leaves it.
  var draft = ArgusProtocol.ComposerDraft(
    agentId: "a1", text: "", textRev: 0, updatedAt: 0, images: [], pickedElements: [])
  /// An older host: every draft method is unknown.
  var draftUnsupported = false
  /// Unreachable: writes fail and leave the device's copy dirty.
  var draftOffline = false
  private(set) var draftAttempts = 0
  private(set) var draftRequests: [ComposerDraftRequest] = []
  private var draftObservers: [@MainActor (ComposerDraftSignal) -> Void] = []
  var observesDrafts: Bool { !draftObservers.isEmpty }

  /// The writes that reached the host, without the reads.
  var draftWrites: [ComposerDraftRequest] {
    draftRequests.filter { if case .get = $0.action { false } else { true } }
  }

  func composerDraft(_ request: ComposerDraftRequest) async throws -> ArgusProtocol.ComposerDraft? {
    draftAttempts += 1
    if draftUnsupported { throw Transport.TransportError.unsupported(method: "agents.draft_get", hostVersion: nil) }
    if draftOffline { throw Transport.TransportError.notReady }
    draftRequests.append(request)
    switch request.action {
    case .get:
      break
    case .setText(let text):
      draft.text = text
      draft.textRev += 1
    case .addImages(let images):
      draft.images += images.filter { image in !draft.images.contains { $0.id == image.id } }
    case .removeImage(let id):
      draft.images.removeAll { $0.id == id }
    case .setImageEdits(let id, let edits):
      if let index = draft.images.firstIndex(where: { $0.id == id }) { draft.images[index].edits = edits }
    case .setElements(let elements):
      draft.pickedElements = elements
    case .clear:
      draft.text = ""
      draft.textRev += 1
      draft.images = []
      draft.pickedElements = []
      return nil
    }
    return draft
  }

  func observeComposerDrafts(owner: AnyObject, _ handler: @escaping @MainActor (ComposerDraftSignal) -> Void) {
    draftObservers.append(handler)
  }

  func emitDraft(_ signal: ComposerDraftSignal) {
    for observer in draftObservers { observer(signal) }
  }
}
