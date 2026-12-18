#if canImport(UIKit)
  import SwiftUI
  import UIKit

  /// A growing text view that accepts pasted images.
  ///
  /// SwiftUI's `TextField` silently drops an image paste, and screenshots are
  /// most of what you send an agent from a phone — so the input is a real
  /// `UITextView` with `paste(_:)` intercepted.
  struct PastingTextView: UIViewRepresentable {
    /// One empty line. The composer starts here and returns here on send.
    public static let collapsedHeight: CGFloat = 36

    @Binding public var text: String
    /// UTF-16 offset of the insertion point, for the caret-aware `@` menu.
    @Binding public var caret: Int
    @Binding public var height: CGFloat
    let controller: PastingTextController
    public var minHeight: CGFloat = Self.collapsedHeight
    public var maxHeight: CGFloat = 120
    public var onPasteImages: ([PlatformImage]) -> Void

    public func makeCoordinator() -> Coordinator {
      Coordinator(text: $text, caret: $caret, height: $height, minHeight: minHeight, maxHeight: maxHeight)
    }

    public func makeUIView(context: Context) -> ImagePastingTextView {
      let view = ImagePastingTextView()
      view.delegate = context.coordinator
      view.onPasteImages = onPasteImages
      view.font = .systemFont(ofSize: 15)
      view.backgroundColor = .clear
      view.textContainerInset = UIEdgeInsets(top: 8, left: 6, bottom: 8, right: 6)
      view.textContainer.lineFragmentPadding = 0
      // Prose, not code: this is where you talk to the agent, so it gets the
      // ordinary keyboard behaviour — QuickType, autocorrect, capitals. Smart
      // punctuation stays off; it mangles the quotes and dashes in a pasted
      // command or path.
      view.autocapitalizationType = .sentences
      view.autocorrectionType = .yes
      view.spellCheckingType = .yes
      view.smartQuotesType = .no
      view.smartDashesType = .no
      view.isScrollEnabled = false
      // The field lives in a stack that already scrolls; let it grow instead.
      view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
      view.text = text
      // The first update only restyles on a new text or theme, and a restored draft has neither.
      view.setCodeStyle(theme: context.environment.theme)
      view.styleCode()
      controller.textView = view
      return view
    }

    public func updateUIView(_ view: ImagePastingTextView, context: Context) {
      // Setting `text` programmatically (a send clearing the field) does not
      // fire the delegate, so the height has to be recomputed here too — and
      // TextKit lays out lazily, so without forcing it `sizeThatFits` still
      // reports the height of the message that was just sent. `layoutIfNeeded`
      // is not enough: it lays out the view, not the text.
      context.coordinator.isUpdating = true
      defer { context.coordinator.isUpdating = false }
      // The text's colours come from the code style.
      var restyle = view.setCodeStyle(theme: context.environment.theme)
      if view.text != text {
        let selection = view.selectedRange
        view.text = text
        // Text from another device (or a restored draft) lands where the model put the caret,
        // keeping a selection that still fits.
        let length = (text as NSString).length
        let target = min(caret, length)
        let kept = selection.location == target ? min(selection.length, length - target) : 0
        view.selectedRange = NSRange(location: target, length: kept)
        let location = view.selectedRange.location
        Task { @MainActor in if caret != location { caret = location } }
        // Before the layout below, which the monospaced spans change.
        view.styleCode()
        restyle = false
        if let layout = view.textLayoutManager {
          layout.ensureLayout(for: layout.documentRange)
        } else {
          // TextKit 1 fallback. Only reached when the view already downgraded —
          // touching `layoutManager` on a TextKit 2 view is what downgrades it.
          view.layoutManager.ensureLayout(for: view.textContainer)
        }
      }
      view.onPasteImages = onPasteImages
      if restyle { view.styleCode() }
      context.coordinator.recalculateHeight(view)
    }

    public final class Coordinator: NSObject, UITextViewDelegate {
      private let text: Binding<String>
      private let caret: Binding<Int>
      private let height: Binding<CGFloat>
      private let minHeight: CGFloat
      private let maxHeight: CGFloat
      private var pendingHeight: Task<Void, Never>?
      /// Set while `updateUIView` writes the text, whose selection change mustn't write state back mid-update.
      var isUpdating = false

      public init(
        text: Binding<String>, caret: Binding<Int>, height: Binding<CGFloat>, minHeight: CGFloat, maxHeight: CGFloat
      ) {
        self.text = text
        self.caret = caret
        self.height = height
        self.minHeight = minHeight
        self.maxHeight = maxHeight
      }

      public func textViewDidChange(_ textView: UITextView) {
        (textView as? ImagePastingTextView)?.styleCode()
        text.wrappedValue = textView.text
        caret.wrappedValue = textView.selectedRange.location
        recalculateHeight(textView)
      }

      public func textViewDidChangeSelection(_ textView: UITextView) {
        guard !isUpdating else { return }
        let location = textView.selectedRange.location
        if caret.wrappedValue != location { caret.wrappedValue = location }
      }

      public func recalculateHeight(_ textView: UITextView) {
        let width = textView.bounds.width
        guard width > 0 else { return }

        // An empty field is one line — say so outright rather than trusting a
        // measurement of text that is no longer there.
        guard !textView.text.isEmpty else {
          textView.isScrollEnabled = false
          apply(minHeight)

          return
        }

        // A scrollable text view reports its *bounds* from `sizeThatFits`, not
        // its content — so once the field had grown past the cap it would never
        // measure small again. Always measure unscrollable, then decide.
        textView.isScrollEnabled = false
        let fitting = textView.sizeThatFits(
          CGSize(width: width, height: .greatestFiniteMagnitude))
        // Past the cap the field stops growing and scrolls internally instead.
        textView.isScrollEnabled = fitting.height > maxHeight

        apply(min(max(fitting.height, minHeight), maxHeight))
      }

      /// Writing straight from `updateUIView` would mutate state mid-update, so
      /// the new height lands on the next turn of the loop.
      ///
      /// Cancelling first — before the no-op guard — is what keeps a send from
      /// springing back: the measurement from the last keystroke is still in
      /// flight when the field is cleared, and landing afterwards it would
      /// restore the height of a message that is already gone.
      private func apply(_ newHeight: CGFloat) {
        pendingHeight?.cancel()
        guard abs(newHeight - height.wrappedValue) > 0.5 else { return }
        pendingHeight = Task { @MainActor in
          guard !Task.isCancelled else { return }
          height.wrappedValue = newHeight
        }
      }
    }
  }

  /// The phone composer's `ComposerEditor`, over its `UITextView`.
  @MainActor
  final class PastingTextController: ComposerEditor {
    fileprivate weak var textView: ImagePastingTextView?

    var caret: Int { textView?.selectedRange.location ?? 0 }

    func replace(with text: String, caret: Int?) {
      guard let view = textView else { return }
      let length = (text as NSString).length
      if let all = view.textRange(from: view.beginningOfDocument, to: view.endOfDocument) {
        // Through `UITextInput`, so the edit is one undo step.
        view.replace(all, withText: text)
      } else {
        view.text = text
      }
      view.selectedRange = NSRange(location: min(caret ?? length, length), length: 0)
      view.delegate?.textViewDidChange?(view)
    }

    func reset() {
      guard let view = textView else { return }
      view.text = ""
      view.undoManager?.removeAllActions()
      view.delegate?.textViewDidChange?(view)
    }

    func restore(_ text: String) {
      textView?.text = text
      textView?.styleCode()
    }

    func focus() {
      textView?.becomeFirstResponder()
    }
  }

  final class ImagePastingTextView: UITextView {
    public var onPasteImages: (([PlatformImage]) -> Void)?
    private(set) var codeStyle = ComposerCodeStyle(size: 15, theme: .dark)
    private var codeStyleKey: ComposerCodeStyle.Key?
    /// The fenced blocks the last restyle found, boxed by `boxLayer`.
    private var fenceRanges: [NSRange] = []
    /// Behind the text, inside the scrolled content: the fenced blocks' boxes.
    private lazy var boxLayer: CAShapeLayer = {
      let box = CAShapeLayer()
      box.actions = ["path": NSNull(), "fillColor": NSNull()]
      layer.insertSublayer(box, at: 0)
      return box
    }()

    /// Resolves the code style for `theme`; true when it changed and the draft needs a restyle.
    @discardableResult
    func setCodeStyle(theme: Theme) -> Bool {
      let key = ComposerCodeStyle.Key(theme: theme, size: font?.pointSize ?? 15)
      guard key != codeStyleKey else { return false }
      codeStyleKey = key
      codeStyle = ComposerCodeStyle(size: key.size, theme: theme)
      // Repaints the whole draft one colour, so only here, before the restyle a new style
      // gets; it is what an empty draft's typing (a keyboard's marked text) starts in.
      textColor = codeStyle.text
      return true
    }

    /// Draws the draft's code: `inline` spans monospaced on a tint, ``` fenced blocks boxed and
    /// syntax-coloured, backticks and language hints dimmed, through the storage's attributes so
    /// the text and the undo history stay untouched. Left alone mid-composition, so a keyboard's
    /// marked text holds.
    func styleCode() {
      guard markedTextRange == nil else { return }
      let selection = selectedRange
      fenceRanges = codeStyle.apply(to: textStorage)
      if selectedRange != selection { selectedRange = selection }
      // What you type next (a keyboard's marked text above all, which waits out the restyle)
      // starts as prose, not in the dimmed backtick or tint it follows. Only when they differ:
      // setting typing attributes on every keystroke can break typing undo coalescing.
      if let typing = codeStyle.proseTyping(typingAttributes) { typingAttributes = typing }
      updateBoxes()
    }

    override func layoutSubviews() {
      super.layoutSubviews()
      updateBoxes()
    }

    /// One rounded box per fenced block, from its layout fragments (TextKit 2). A view that fell
    /// back to TextKit 1 draws none rather than touch `layoutManager` (see `updateUIView`).
    private func updateBoxes() {
      guard !fenceRanges.isEmpty || boxLayer.path != nil else { return }
      let path = CGMutablePath()
      if let layout = textLayoutManager, let content = layout.textContentManager {
        let length = textStorage.length
        let origin = CGPoint(x: textContainerInset.left, y: textContainerInset.top)
        for range in fenceRanges {
          let clamped = NSIntersectionRange(range, NSRange(location: 0, length: length))
          guard clamped.length > 0,
            let start = content.location(content.documentRange.location, offsetBy: clamped.location),
            let end = content.location(start, offsetBy: clamped.length),
            let textRange = NSTextRange(location: start, end: end)
          else { continue }
          layout.ensureLayout(for: textRange)
          var lines = CGRect.null
          layout.enumerateTextLayoutFragments(from: start, options: []) { fragment in
            guard fragment.rangeInElement.location.compare(end) == .orderedAscending else { return false }
            lines = lines.union(fragment.layoutFragmentFrame)
            return true
          }
          // An unclosed fence that ends in a newline owns the empty line the caret sits on.
          if NSMaxRange(clamped) == length, textStorage.mutableString.character(at: length - 1) == 0x0A {
            let caret = caretRect(for: endOfDocument)
            lines = lines.union(CGRect(x: 0, y: caret.minY - origin.y, width: 1, height: caret.height))
          }
          guard !lines.isNull else { continue }
          let box = ComposerCodeStyle.box(lines: lines, containerWidth: textContainer.size.width)
            .offsetBy(dx: origin.x, dy: origin.y)
          // CGPath asserts on a corner more than half the box, which a lone fence line can be.
          guard !box.isNull, box.height > 0 else { continue }
          let radius = min(ComposerCodeStyle.boxRadius, box.width / 2, box.height / 2)
          path.addRoundedRect(in: box, cornerWidth: radius, cornerHeight: radius)
        }
      }
      boxLayer.fillColor = codeStyle.tint.cgColor
      boxLayer.path = path.isEmpty ? nil : path
    }

    /// Offer Paste when the pasteboard holds images, which UIKit would
    /// otherwise hide for a plain-text view.
    public override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
      if action == #selector(paste(_:)), UIPasteboard.general.hasImages {
        return true
      }
      return super.canPerformAction(action, withSender: sender)
    }

    public override func paste(_ sender: Any?) {
      let pasteboard = UIPasteboard.general
      if pasteboard.hasImages, let images = pasteboard.images, !images.isEmpty {
        let names = [pasteboard.url?.absoluteString].compactMap { $0 }
        if let text = PastedText.besideImages(pasteboard.string, naming: names) {
          insertText(text)
        }
        onPasteImages?(images)
        return
      }
      super.paste(sender)
    }
  }
#endif
