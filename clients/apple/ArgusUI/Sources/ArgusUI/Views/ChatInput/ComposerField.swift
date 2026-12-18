#if os(macOS)
  import AppKit
  import SwiftUI
  import UniformTypeIdentifiers

  /// The Mac composer's `ComposerEditor`, over its `NSTextView`.
  @MainActor
  final class ComposerController: ComposerEditor {
    private weak var textView: ComposerTextView?
    fileprivate var wantsFocus = false

    func attach(_ view: ComposerTextView) {
      textView = view
      view.controller = self
    }

    /// Replace the whole text as one undoable edit, caret at `caret` (UTF-16).
    func replace(with text: String, caret: Int? = nil) {
      guard let view = textView else { return }
      let range = NSRange(location: 0, length: (view.string as NSString).length)
      guard view.shouldChangeText(in: range, replacementString: text) else { return }
      view.replaceCharacters(in: range, with: text)
      let location = min(caret ?? (text as NSString).length, (text as NSString).length)
      // Before `didChangeText`, so the change reports the new caret.
      view.setSelectedRange(NSRange(location: location, length: 0))
      view.didChangeText()
    }

    /// Start over — after a send, ⌘Z shouldn't resurrect the message.
    func reset() {
      guard let view = textView else { return }
      view.string = ""
      view.undoManager?.removeAllActions()
      view.didChangeText()
    }

    func restore(_ text: String) {
      textView?.string = text
      textView?.styleCode()
    }

    func focus() {
      guard let view = textView, let window = view.window else {
        wantsFocus = true
        return
      }
      window.makeFirstResponder(view)
    }

    var caret: Int { textView?.selectedRange().location ?? 0 }
  }

  /// The macOS composer: an `NSTextView` that grows with its text, draws its
  /// own placeholder and argument hint, and routes keys, pastes and drops.
  struct ComposerField: NSViewRepresentable {
    static let minHeight: CGFloat = 38
    static let maxHeight: CGFloat = 160

    @Binding var text: String
    @Binding var caret: Int
    @Binding var height: CGFloat
    @Binding var isDropTarget: Bool
    let controller: ComposerController
    var placeholder: String
    var argumentHint: String?
    var isEnabled = true
    var onKey: (ComposerKey) -> Bool
    var onDrop: (ComposerDrop) -> Void
    /// Hold-to-talk: true on the key's press, false on its release.
    var onPushToTalk: ((Bool) -> Void)?

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeNSView(context: Context) -> NSScrollView {
      let scroll = NSScrollView()
      scroll.drawsBackground = false
      scroll.hasVerticalScroller = true
      scroll.autohidesScrollers = true
      scroll.borderType = .noBorder

      let view = ComposerTextView()
      view.delegate = context.coordinator
      view.font = .systemFont(ofSize: 13)
      view.drawsBackground = false
      view.isRichText = false
      view.importsGraphics = false
      view.allowsUndo = true
      view.textContainerInset = NSSize(width: 6, height: 10)
      view.textContainer?.lineFragmentPadding = 0
      view.isAutomaticQuoteSubstitutionEnabled = false
      view.isAutomaticDashSubstitutionEnabled = false
      view.isAutomaticTextReplacementEnabled = false
      view.isVerticallyResizable = true
      view.isHorizontallyResizable = false
      view.autoresizingMask = [.width]
      view.textContainer?.widthTracksTextView = true
      view.registerForDraggedTypes(view.acceptableDragTypes)
      view.string = text
      controller.attach(view)
      scroll.documentView = view
      return scroll
    }

    func updateNSView(_ scroll: NSScrollView, context: Context) {
      guard let view = scroll.documentView as? ComposerTextView else { return }
      context.coordinator.parent = self
      context.coordinator.isUpdating = true
      defer { context.coordinator.isUpdating = false }
      // Restyling rescans the whole draft, so only when something it draws from changed.
      var restyle = false
      if view.string != text {
        restyle = true
        let selection = view.selectedRange()
        view.string = text
        // Text from another device (or a restored draft) lands where the model put the caret,
        // keeping a selection that still fits; undo can't step back across it.
        let length = (text as NSString).length
        let location = min(caret, length)
        let kept = selection.location == location ? min(selection.length, length - location) : 0
        view.setSelectedRange(NSRange(location: location, length: kept))
        view.undoManager?.removeAllActions()
        let caret = view.selectedRange().location
        Task { @MainActor in if self.caret != caret { self.caret = caret } }
      }
      view.placeholder = placeholder
      let size = TextScale.shared(13)
      if view.font?.pointSize != size {
        view.font = .systemFont(ofSize: size)
        restyle = true
      }
      view.isEditable = isEnabled
      view.argumentHint = argumentHint
      view.onKey = onKey
      view.onDrop = onDrop
      view.onPushToTalk = onPushToTalk
      view.onDragHighlight = { isDropTarget = $0 }
      let theme = context.environment.theme
      view.insertionPointColor = NSColor(theme.text)
      view.mutedColor = NSColor(theme.textMuted)
      // The text's colours come from the code style. `textColor` repaints the whole draft one
      // colour, so it is set only with a new style, which restyles right after; it is still
      // what an empty draft's typing (an input method's marked text) starts in.
      let key = ComposerCodeStyle.Key(theme: theme, size: size)
      if view.codeStyleKey != key {
        view.codeStyleKey = key
        view.codeStyle = ComposerCodeStyle(size: size, theme: theme)
        view.textColor = view.codeStyle.text
        restyle = true
      }
      if restyle { view.styleCode() }
      view.needsDisplay = true
      context.coordinator.recalculateHeight(view)
    }

    @MainActor
    final class Coordinator: NSObject, NSTextViewDelegate {
      var parent: ComposerField
      var isUpdating = false
      private var pendingHeight: Task<Void, Never>?
      /// The composer's own history, so a send can clear it without touching
      /// the window's.
      private let undo = UndoManager()

      init(_ parent: ComposerField) { self.parent = parent }

      func undoManager(for view: NSTextView) -> UndoManager? { undo }

      func textDidChange(_ notification: Notification) {
        guard let view = notification.object as? ComposerTextView else { return }
        view.styleCode()
        parent.text = view.string
        parent.caret = view.selectedRange().location
        recalculateHeight(view)
      }

      func textViewDidChangeSelection(_ notification: Notification) {
        guard !isUpdating, let view = notification.object as? NSTextView else { return }
        let location = view.selectedRange().location
        if parent.caret != location { parent.caret = location }
      }

      func recalculateHeight(_ view: NSTextView) {
        guard !view.string.isEmpty, let container = view.textContainer,
          let layout = view.layoutManager
        else {
          apply(ComposerField.minHeight)
          return
        }
        layout.ensureLayout(for: container)
        let used = layout.usedRect(for: container).height + view.textContainerInset.height * 2
        apply(min(max(used.rounded(.up), ComposerField.minHeight), ComposerField.maxHeight))
      }

      /// Lands on the next turn so `updateNSView` never mutates state mid-update.
      private func apply(_ newHeight: CGFloat) {
        pendingHeight?.cancel()
        guard abs(newHeight - parent.height) > 0.5 else { return }
        pendingHeight = Task { @MainActor in
          guard !Task.isCancelled else { return }
          self.parent.height = newHeight
        }
      }
    }
  }

  final class ComposerTextView: NSTextView {
    weak var controller: ComposerController?
    var placeholder = ""
    var argumentHint: String?
    var mutedColor = NSColor.placeholderTextColor
    var codeStyle = ComposerCodeStyle(size: 13, theme: .dark)
    var codeStyleKey: ComposerCodeStyle.Key?
    /// The fenced blocks the last restyle found, boxed by `drawBackground`.
    private var fenceRanges: [NSRange] = []
    var onKey: ((ComposerKey) -> Bool)?
    var onDrop: ((ComposerDrop) -> Void)?
    var onDragHighlight: ((Bool) -> Void)?
    var onPushToTalk: ((Bool) -> Void)?
    private var talking = false

    override func viewDidMoveToWindow() {
      super.viewDidMoveToWindow()
      guard let controller, controller.wantsFocus, let window else { return }
      controller.wantsFocus = false
      window.makeFirstResponder(self)
    }

    // MARK: Code

    /// Draws the draft's code: `inline` spans monospaced on a tint, ``` fenced blocks boxed and
    /// syntax-coloured, backticks and language hints dimmed. A plain-text view still shows what
    /// is set on its storage; none of it reaches the undo history or the text. Left alone
    /// mid-composition, so an input method's marked text holds.
    func styleCode() {
      guard let storage = textStorage, !hasMarkedText() else { return }
      fenceRanges = codeStyle.apply(to: storage)
      // What you type next (an input method's marked text above all, which waits out the
      // restyle) starts as prose, not in the dimmed backtick or tint it follows. Only when they
      // differ: setting typing attributes on every keystroke can break typing undo coalescing.
      if let typing = codeStyle.proseTyping(typingAttributes) { typingAttributes = typing }
      needsDisplay = true
    }

    override func drawBackground(in rect: NSRect) {
      super.drawBackground(in: rect)
      guard !fenceRanges.isEmpty, let layout = layoutManager, let container = textContainer else { return }
      let length = textStorage?.length ?? 0
      codeStyle.tint.setFill()
      for range in fenceRanges {
        // A restyle waiting out marked text can leave a range past the end.
        let clamped = NSIntersectionRange(range, NSRange(location: 0, length: length))
        guard clamped.length > 0 else { continue }
        let glyphs = layout.glyphRange(forCharacterRange: clamped, actualCharacterRange: nil)
        var lines = CGRect.null
        layout.enumerateLineFragments(forGlyphRange: glyphs) { rect, _, _, _, _ in lines = lines.union(rect) }
        // An unclosed fence that ends in a newline owns the empty line the caret sits on.
        if NSMaxRange(clamped) == length, (string as NSString).character(at: length - 1) == 0x0A,
          layout.extraLineFragmentTextContainer != nil
        {
          lines = lines.union(layout.extraLineFragmentRect)
        }
        guard !lines.isNull else { continue }
        let box = ComposerCodeStyle.box(lines: lines, containerWidth: container.size.width)
          .offsetBy(dx: textContainerOrigin.x, dy: textContainerOrigin.y)
        guard box.intersects(rect) else { continue }
        let radius = ComposerCodeStyle.boxRadius
        NSBezierPath(roundedRect: box, xRadius: radius, yRadius: radius).fill()
      }
    }

    // MARK: Keys

    override func keyDown(with event: NSEvent) {
      if Self.isPushToTalk(event), let onPushToTalk, !hasMarkedText() {
        // Held keys repeat; only the first press starts listening.
        if !event.isARepeat, !talking {
          talking = true
          onPushToTalk(true)
        }
        return
      }
      if !hasMarkedText(), let key = composerKey(event), onKey?(key) == true { return }
      super.keyDown(with: event)
    }

    /// Releasing Space ends it, whether or not ⌥ is still down.
    override func keyUp(with event: NSEvent) {
      if talking, event.keyCode == Self.spaceKey {
        talking = false
        onPushToTalk?(false)
        return
      }
      super.keyUp(with: event)
    }

    override func resignFirstResponder() -> Bool {
      if talking {
        talking = false
        onPushToTalk?(false)
      }
      return super.resignFirstResponder()
    }

    private static let spaceKey: UInt16 = 49

    /// ⌥Space, held.
    static func isPushToTalk(_ event: NSEvent) -> Bool {
      event.keyCode == spaceKey
        && event.modifierFlags.intersection(.deviceIndependentFlagsMask).subtracting([.capsLock, .function]) == .option
    }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
      if window?.firstResponder === self, let key = composerKey(event), key == .commandPeriod,
        onKey?(key) == true
      {
        return true
      }
      return super.performKeyEquivalent(with: event)
    }

    private func composerKey(_ event: NSEvent) -> ComposerKey? {
      let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
      let shift = flags.contains(.shift)
      if flags.contains(.command), event.charactersIgnoringModifiers == "." {
        return .commandPeriod
      }
      switch event.keyCode {
      case 36, 76:
        return flags.subtracting([.capsLock, .function, .numericPad]) == .option ? .optionReturn : .returnKey(shift: shift)
      case 48: return .tab(shift: shift)
      case 126 where flags.isDisjoint(with: [.command, .option, .shift]): return .up
      case 125 where flags.isDisjoint(with: [.command, .option, .shift]): return .down
      case 53: return .escape
      default: return nil
      }
    }

    // MARK: Paste and drop

    /// Images and files on top of plain text. A plain-text view reads only
    /// strings, so without these ⌘V of an image is disabled and AppKit drops
    /// our drag registration whenever it re-registers (e.g. on `isEditable`).
    static let attachmentTypes: [NSPasteboard.PasteboardType] = [.fileURL, .png, .tiff]

    override var readablePasteboardTypes: [NSPasteboard.PasteboardType] {
      super.readablePasteboardTypes + Self.attachmentTypes
    }

    override var acceptableDragTypes: [NSPasteboard.PasteboardType] {
      super.acceptableDragTypes + Self.attachmentTypes
    }

    override func validateUserInterfaceItem(_ item: NSValidatedUserInterfaceItem) -> Bool {
      if item.action == #selector(paste(_:)), isEditable, Self.hasAttachment(on: .general) {
        return true
      }
      return super.validateUserInterfaceItem(item)
    }

    /// A cheap type check for menu validation; `drop(from:)` decodes.
    static func hasAttachment(on pasteboard: NSPasteboard) -> Bool {
      pasteboard.availableType(from: attachmentTypes) != nil
        || pasteboard.canReadObject(forClasses: [NSImage.self], options: nil)
    }

    override func paste(_ sender: Any?) {
      if let drop = Self.drop(from: .general, pasted: true) {
        switch drop {
        case .images:
          if let text = Self.textBesideImages(on: .general) {
            insertText(text, replacementRange: selectedRange())
          }
          onDrop?(drop)
          return
        case .element, .frames:
          onDrop?(drop)
          return
        // Finder copies carry the file's icon as an image; never attach that.
        case .files: break
        }
      }
      pasteAsPlainText(sender)
    }

    /// Text copied together with images, minus a Finder copy's file names or an image's URL.
    static func textBesideImages(on pasteboard: NSPasteboard) -> String? {
      let urls =
        (pasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true])
          as? [URL]) ?? []
      let names =
        urls.flatMap { [$0.lastPathComponent, $0.path, $0.absoluteString] }
        + [pasteboard.string(forType: .URL)].compactMap { $0 }
      return PastedText.besideImages(pasteboard.string(forType: .string), naming: names)
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
      guard Self.drop(from: sender.draggingPasteboard, pasted: false) != nil else {
        return super.draggingEntered(sender)
      }
      onDragHighlight?(true)
      return .copy
    }

    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
      Self.drop(from: sender.draggingPasteboard, pasted: false) != nil
        ? .copy : super.draggingUpdated(sender)
    }

    override func draggingExited(_ sender: NSDraggingInfo?) {
      onDragHighlight?(false)
      super.draggingExited(sender)
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
      onDragHighlight?(false)
      guard let drop = Self.drop(from: sender.draggingPasteboard, pasted: false) else {
        return super.performDragOperation(sender)
      }
      window?.makeFirstResponder(self)
      onDrop?(drop)
      return true
    }

    /// Files win over image data: a file's pasteboard entry also carries its
    /// icon. Image files attach; any other file becomes a mention.
    static func drop(from pasteboard: NSPasteboard, pasted: Bool) -> ComposerDrop? {
      let urls =
        (pasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true])
          as? [URL]) ?? []
      if !urls.isEmpty {
        let images = urls.filter(ImageAttachments.isImage).compactMap(
          ImageAttachments.pending(fromFile:))
        let others = urls.filter { !ImageAttachments.isImage($0) }
        if !images.isEmpty, others.isEmpty || pasted { return .images(images, pasted: pasted) }
        return .files(urls)
      }
      if let png = pasteboard.data(forType: .png),
        let image = ImageAttachments.pending(data: png, type: .png)
      {
        return .images([image], pasted: pasted)
      }
      if let images = pasteboard.readObjects(forClasses: [NSImage.self]) as? [NSImage],
        !images.isEmpty
      {
        let pending = images.compactMap { image in
          image.tiffRepresentation.flatMap { ImageAttachments.pending(data: $0, type: .tiff) }
        }
        return pending.isEmpty ? nil : .images(pending, pasted: pasted)
      }
      return nil
    }

    // MARK: Drawing

    override func draw(_ dirtyRect: NSRect) {
      super.draw(dirtyRect)
      // `font` is the first character's, monospaced when the draft opens with code.
      let attributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: font?.pointSize ?? 13), .foregroundColor: mutedColor,
      ]
      let origin = NSPoint(x: textContainerInset.width, y: textContainerInset.height)
      if string.isEmpty {
        let style = NSMutableParagraphStyle()
        style.lineBreakMode = .byTruncatingTail
        var truncating = attributes
        truncating[.paragraphStyle] = style
        let width = bounds.width - textContainerInset.width * 2
        placeholder.draw(
          in: NSRect(origin: origin, size: NSSize(width: width, height: font?.boundingRectForFont.height ?? 18)),
          withAttributes: truncating)
      } else if let argumentHint, let end = endOfTextPoint() {
        argumentHint.draw(at: end, withAttributes: attributes)
      }
    }

    /// Where the next typed character would go, in view coordinates.
    private func endOfTextPoint() -> NSPoint? {
      guard let layout = layoutManager, let container = textContainer,
        layout.numberOfGlyphs > 0
      else { return nil }
      let last = layout.numberOfGlyphs - 1
      let rect = layout.boundingRect(
        forGlyphRange: NSRange(location: last, length: 1), in: container)
      return NSPoint(
        x: rect.maxX + textContainerInset.width, y: rect.minY + textContainerInset.height)
    }
  }
#endif
