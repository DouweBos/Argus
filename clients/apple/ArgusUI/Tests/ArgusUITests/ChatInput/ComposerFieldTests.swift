#if os(macOS)
  import AppKit
  import Testing

  @testable import ArgusUI

  /// The text view itself, driven in-process: which keys reach the composer,
  /// what a pasteboard turns into, and how edits land in the undo history.
  @MainActor
  @Suite("ComposerTextView")
  struct ComposerFieldTests {
    private func key(
      _ code: UInt16, _ characters: String, _ flags: NSEvent.ModifierFlags = []
    ) -> NSEvent {
      NSEvent.keyEvent(
        with: .keyDown, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: 0,
        context: nil, characters: characters, charactersIgnoringModifiers: characters,
        isARepeat: false, keyCode: code)!
    }

    private func field() -> (ComposerTextView, Recorder) {
      let view = ComposerTextView()
      view.allowsUndo = true
      let recorder = Recorder()
      view.onKey = { key in
        recorder.keys.append(key)
        return recorder.consume
      }
      return (view, recorder)
    }

    final class Recorder {
      var keys: [ComposerKey] = []
      var consume = true
    }

    @Test("Return, ⇧Return, ⌘Return, ⌥Return, Tab, arrows and Esc reach the composer")
    func keys() {
      let (view, recorder) = field()
      view.keyDown(with: key(36, "\r"))
      view.keyDown(with: key(36, "\r", .shift))
      view.keyDown(with: key(36, "\r", .command))
      view.keyDown(with: key(36, "\r", .option))
      view.keyDown(with: key(48, "\t", .shift))
      view.keyDown(with: key(126, ""))
      view.keyDown(with: key(125, ""))
      view.keyDown(with: key(53, "\u{1b}"))
      #expect(
        recorder.keys == [
          .returnKey(shift: false), .returnKey(shift: true), .returnKey(shift: false), .optionReturn,
          .tab(shift: true), .up, .down, .escape,
        ])
    }

    @Test("⌘. is recognised; ⌥↑ moves the caret instead")
    func modifiers() {
      let (view, recorder) = field()
      view.keyDown(with: key(47, ".", .command))
      view.keyDown(with: key(126, "", .option))
      #expect(recorder.keys == [.commandPeriod])
    }

    @Test("a key the composer passes on reaches the text")
    func passThrough() {
      let (view, recorder) = field()
      recorder.consume = false
      view.keyDown(with: key(0, "a"))
      #expect(recorder.keys.isEmpty)
    }

    @Test("pasted image data attaches; text and Finder files don't")
    func pasteboard() throws {
      let board = NSPasteboard(name: .init("argus-test-\(UUID().uuidString)"))
      defer { board.releaseGlobally() }

      board.clearContents()
      board.setString("hello", forType: .string)
      #expect(ComposerTextView.drop(from: board, pasted: true).map { _ in true } == nil)

      let png = try #require(
        Data(
          base64Encoded:
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
        ))
      board.clearContents()
      board.setData(png, forType: .png)
      guard case .images(let images, true)? = ComposerTextView.drop(from: board, pasted: true)
      else {
        Issue.record("expected a pasted image")
        return
      }
      #expect(images.first?.attachment.mediaType == "image/png")

      let file = FileManager.default.temporaryDirectory.appendingPathComponent(
        "argus-\(UUID().uuidString).txt")
      try Data("x".utf8).write(to: file)
      defer { try? FileManager.default.removeItem(at: file) }
      board.clearContents()
      board.writeObjects([file as NSURL])
      guard case .files(let urls, false)? = ComposerTextView.drop(from: board, pasted: false) else {
        Issue.record("expected a file drop")
        return
      }
      #expect(urls.map(\.lastPathComponent) == [file.lastPathComponent])

      let image = FileManager.default.temporaryDirectory.appendingPathComponent(
        "argus-\(UUID().uuidString).png")
      try png.write(to: image)
      defer { try? FileManager.default.removeItem(at: image) }
      board.clearContents()
      board.writeObjects([image as NSURL])
      guard case .images(let dropped, false)? = ComposerTextView.drop(from: board, pasted: false)
      else {
        Issue.record("expected a dropped image file")
        return
      }
      #expect(dropped.first?.attachment.data == png.base64EncodedString())
    }

    @Test("text pasted with an image is kept; a Finder copy's file name is not")
    func textBesideImages() throws {
      let board = NSPasteboard(name: .init("argus-test-\(UUID().uuidString)"))
      defer { board.releaseGlobally() }
      board.clearContents()
      board.setData(Data([0]), forType: .png)
      board.setString("see the error", forType: .string)
      #expect(ComposerTextView.textBesideImages(on: board) == "see the error")

      let image = FileManager.default.temporaryDirectory.appendingPathComponent(
        "argus-\(UUID().uuidString).png")
      try Data([0]).write(to: image)
      defer { try? FileManager.default.removeItem(at: image) }
      board.clearContents()
      board.writeObjects([image as NSURL])
      board.setString(image.lastPathComponent, forType: .string)
      #expect(ComposerTextView.textBesideImages(on: board) == nil)
    }

    @Test("images and files stay pasteable and droppable on a plain-text composer")
    func attachmentTypes() {
      let plain = NSTextView()
      plain.isRichText = false
      plain.importsGraphics = false
      // What made ⌘V of an image a no-op: a plain-text view reads strings only.
      #expect(!plain.readablePasteboardTypes.contains(.png))

      let view = ComposerTextView()
      view.isRichText = false
      view.importsGraphics = false
      view.registerForDraggedTypes(view.acceptableDragTypes)
      view.isEditable = false
      view.isEditable = true
      for type in ComposerTextView.attachmentTypes {
        #expect(view.readablePasteboardTypes.contains(type))
        #expect(view.registeredDraggedTypes.contains(type))
      }

      let board = NSPasteboard(name: .init("argus-test-\(UUID().uuidString)"))
      defer { board.releaseGlobally() }
      board.clearContents()
      board.setString("hello", forType: .string)
      #expect(!ComposerTextView.hasAttachment(on: board))
      board.clearContents()
      board.setData(Data([0]), forType: .tiff)
      #expect(ComposerTextView.hasAttachment(on: board))
    }

    @Test("accepting a suggestion is undoable; a send clears the history")
    func undo() {
      let view = ComposerTextView()
      view.allowsUndo = true
      let undo = UndoManager()
      undo.groupsByEvent = false
      let delegate = UndoDelegate(undo)
      view.delegate = delegate
      let controller = ComposerController()
      controller.attach(view)

      undo.beginUndoGrouping()
      controller.replace(with: "/review ", caret: 3)
      undo.endUndoGrouping()
      #expect(view.string == "/review ")
      #expect(controller.caret == 3)
      #expect(undo.canUndo)
      undo.undo()
      #expect(view.string == "")

      undo.beginUndoGrouping()
      controller.replace(with: "sent")
      undo.endUndoGrouping()
      controller.reset()
      #expect(view.string == "")
      #expect(!undo.canUndo)
    }

    @Test func codeSpansDrawMonospacedWithoutTouchingTheText() {
      let (view, _) = field()
      let undo = UndoManager()
      let delegate = UndoDelegate(undo)
      view.delegate = delegate
      view.font = .systemFont(ofSize: 13)
      view.string = "run `ls` now"
      view.setSelectedRange(NSRange(location: 6, length: 0))
      view.styleCode()
      #expect(view.selectedRange() == NSRange(location: 6, length: 0))
      #expect(!undo.canUndo)
      let storage = view.textStorage!
      let code = storage.attribute(.font, at: 5, effectiveRange: nil) as? NSFont
      let prose = storage.attribute(.font, at: 0, effectiveRange: nil) as? NSFont
      #expect(code?.fontDescriptor.symbolicTraits.contains(.monoSpace) == true)
      #expect(prose?.fontDescriptor.symbolicTraits.contains(.monoSpace) == false)
      #expect(storage.attribute(.backgroundColor, at: 0, effectiveRange: nil) == nil)
      #expect(storage.attribute(.backgroundColor, at: 4, effectiveRange: nil) != nil)
      #expect(view.string == "run `ls` now")
    }

    @Test func aDraftThatOpensWithCodeKeepsItsProseInTheBodyFont() {
      let (view, _) = field()
      view.font = .systemFont(ofSize: 13)
      view.string = "`ls` now"
      view.styleCode()
      view.styleCode()
      let prose = view.textStorage!.attribute(.font, at: 5, effectiveRange: nil) as? NSFont
      #expect(prose?.fontDescriptor.symbolicTraits.contains(.monoSpace) == false)
    }

    @Test func restylingAnUnchangedDraftEditsNothing() {
      let (view, _) = field()
      view.font = .systemFont(ofSize: 13)
      view.string = "a\n```swift\nlet a = 1\n```\nafter `x` y"
      view.styleCode()
      let watcher = EditWatcher()
      view.textStorage!.delegate = watcher
      view.styleCode()
      #expect(watcher.edits == 0)
    }

    @Test func proseTypedWithTheViewsOwnParagraphStyleIsLeftAlone() {
      let (view, _) = field()
      view.font = .systemFont(ofSize: 13)
      view.string = "```\nx\n```\nafter"
      view.styleCode()
      let storage = view.textStorage!
      storage.addAttribute(.paragraphStyle, value: NSParagraphStyle.default, range: NSRange(location: 10, length: 5))
      let watcher = EditWatcher()
      storage.delegate = watcher
      view.styleCode()
      #expect(watcher.edits == 0)
    }

    @Test func aSpanThatLosesItsClosingBackticksTurnsPlain() {
      let (view, _) = field()
      view.font = .systemFont(ofSize: 13)
      view.string = "run `ls` now"
      view.styleCode()
      view.textStorage!.replaceCharacters(in: NSRange(location: 7, length: 1), with: "")
      view.styleCode()
      let storage = view.textStorage!
      let font = storage.attribute(.font, at: 5, effectiveRange: nil) as? NSFont
      #expect(font?.fontDescriptor.symbolicTraits.contains(.monoSpace) == false)
      #expect(storage.attribute(.backgroundColor, at: 4, effectiveRange: nil) == nil)
    }

    @Test func aFencedBlockIsBoxedDimmedAndHighlighted() {
      let (view, _) = field()
      view.font = .systemFont(ofSize: 13)
      view.string = "look:\n```swift\nlet a = 1\n```\nafter"
      view.styleCode()
      let storage = view.textStorage!
      let style = view.codeStyle
      let color = { (at: Int) in storage.attribute(.foregroundColor, at: at, effectiveRange: nil) as? NSColor }
      // The fence lines, the language hint with them, are dimmed.
      #expect(color(6) == style.muted)
      #expect(color(11) == style.muted)
      #expect(color(26) == style.muted)
      // `let` is a keyword in the body; the prose after the block is text again.
      #expect(color(16) == style.syntax[.keyword])
      #expect(color(30) == style.text)
      // A boxed block carries no tint of its own, and is inset from its box.
      for index in 6..<29 { #expect(storage.attribute(.backgroundColor, at: index, effectiveRange: nil) == nil) }
      let paragraph = storage.attribute(.paragraphStyle, at: 16, effectiveRange: nil) as? NSParagraphStyle
      #expect(paragraph?.headIndent == ComposerCodeStyle.fenceInset)
      #expect(storage.attribute(.paragraphStyle, at: 0, effectiveRange: nil) == nil)
    }

    @Test func inlineBackticksAreDimmedOnTheTint() {
      let (view, _) = field()
      view.string = "run `ls` now"
      view.styleCode()
      let storage = view.textStorage!
      #expect(storage.attribute(.foregroundColor, at: 4, effectiveRange: nil) as? NSColor == view.codeStyle.muted)
      #expect(storage.attribute(.foregroundColor, at: 5, effectiveRange: nil) as? NSColor == view.codeStyle.text)
      #expect(storage.attribute(.backgroundColor, at: 4, effectiveRange: nil) as? NSColor == view.codeStyle.tint)
    }

    @Test func typingAfterAFencedBlockStartsAsProse() {
      let (view, _) = field()
      view.string = "```\nx\n```\n"
      view.setSelectedRange(NSRange(location: 10, length: 0))
      view.styleCode()
      #expect(view.typingAttributes[.paragraphStyle] as? NSParagraphStyle != view.codeStyle.fence)
      #expect(view.typingAttributes[.font] as? NSFont == view.codeStyle.base)
    }

    final class EditWatcher: NSObject, NSTextStorageDelegate {
      var edits = 0
      func textStorage(
        _ textStorage: NSTextStorage, didProcessEditing editedMask: NSTextStorageEditActions, range: NSRange,
        changeInLength delta: Int
      ) { edits += 1 }
    }

    final class UndoDelegate: NSObject, NSTextViewDelegate {
      let undo: UndoManager
      init(_ undo: UndoManager) { self.undo = undo }
      func undoManager(for view: NSTextView) -> UndoManager? { undo }
    }
  }

#endif
