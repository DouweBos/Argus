import AppKit
import ArgusUI

/// A fenced block: a tinted, bordered box whose text never wraps and scrolls
/// sideways instead. The transcript hands it a sideways wheel over it, and a
/// vertical one still scrolls the transcript (`TranscriptScrollView.takeWheel`).
/// While the pointer is on it, a button at its top trailing corner copies just
/// its code.
final class TranscriptCodeBlockView: NSView {
  static let insets = NSSize(width: 16, height: 12)
  static let copyInset: CGFloat = 6

  let text = TranscriptNSTextView.make()
  let copyButton = TranscriptCodeCopyButton()
  private let scroll = NSScrollView()
  /// Measured rather than `text.textStorage`: the measurer caches by identity,
  /// and the storage is one object for every string a streamed block grows through.
  private var content = NSAttributedString()
  private var transcriptScrolled: NSObjectProtocol?

  override var isFlipped: Bool { true }

  init() {
    super.init(frame: .zero)
    wantsLayer = true
    layer?.cornerRadius = 6
    layer?.borderWidth = 1
    text.textContainer?.widthTracksTextView = false
    text.textContainer?.size = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
    text.isHorizontallyResizable = true
    // A text view never grows past its max size, which starts at its first frame.
    text.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
    text.autoresizingMask = []
    text.textContainerInset = Self.insets
    scroll.drawsBackground = false
    scroll.hasVerticalScroller = false
    scroll.hasHorizontalScroller = true
    scroll.autohidesScrollers = true
    scroll.verticalScrollElasticity = .none
    scroll.documentView = text
    addSubview(scroll)
    copyButton.onCopy = { [weak self] in self?.copyCode() }
    addSubview(copyButton)
    addTrackingArea(
      NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeInActiveApp, .inVisibleRect], owner: self))
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  func setContent(_ content: NSAttributedString) {
    self.content = content
    text.setContent(content)
    needsLayout = true
    updateCopyButton()
  }

  override func layout() {
    super.layout()
    scroll.frame = bounds
    let natural = TextMeasurer.size(of: content, width: nil)
    text.frame = NSRect(
      x: 0, y: 0, width: max(ceil(natural.width) + Self.insets.width * 2, bounds.width),
      height: ceil(natural.height) + Self.insets.height * 2)
    let side = TranscriptCodeCopyButton.side
    copyButton.frame = NSRect(x: bounds.maxX - side - Self.copyInset, y: Self.copyInset, width: side, height: side)
  }

  override func updateLayer() {
    layer?.backgroundColor = TranscriptStyle.codeBlockBackground.cgColor
    layer?.borderColor = TranscriptStyle.codeBlockBorder.cgColor
  }

  override var wantsUpdateLayer: Bool { true }

  // MARK: Scrolling

  /// Its lines run past its width, so there is somewhere to scroll.
  var overflows: Bool {
    text.frame.width > scroll.contentView.bounds.width + 0.5
  }

  /// It can move the way `event` pushes it; at that edge the swipe is left to the window (back and forward).
  func canScrollSideways(_ event: NSEvent) -> Bool {
    let x = scroll.contentView.bounds.minX
    let limit = max(text.frame.width - scroll.contentView.bounds.width, 0)
    return event.scrollingDeltaX > 0 ? x > 0 : x < limit
  }

  /// A sideways wheel the transcript took for this block, momentum included.
  /// Moved here rather than through `NSScrollView.scrollWheel`, which drops an
  /// event it didn't hit-test itself.
  func scrollSideways(with event: NSEvent) {
    let clip = scroll.contentView
    // A notched wheel counts lines.
    let delta = event.scrollingDeltaX * (event.hasPreciseScrollingDeltas ? 1 : 10)
    let limit = max(text.frame.width - clip.bounds.width, 0)
    let x = min(max(clip.bounds.minX - delta, 0), limit)
    guard x != clip.bounds.minX else { return }
    if event.phase.contains(.began) || (event.phase.isEmpty && event.momentumPhase.isEmpty) {
      scroll.flashScrollers()
    }
    clip.scroll(to: NSPoint(x: x, y: clip.bounds.minY))
    scroll.reflectScrolledClipView(clip)
  }

  // MARK: Copy

  override func mouseEntered(with event: NSEvent) { updateCopyButton() }
  override func mouseExited(with event: NSEvent) { updateCopyButton() }

  /// Shown while the pointer is on the block, wherever it is now rather than
  /// what the last enter or exit said: the transcript scrolls under a still
  /// pointer, and a reused block takes new content without either event.
  func updateCopyButton() {
    guard let window, !isHiddenOrHasHiddenAncestor else { return copyButton.setShown(false) }
    let point = convert(window.mouseLocationOutsideOfEventStream, from: nil)
    copyButton.setShown(visibleRect.contains(point))
  }

  override func viewDidMoveToWindow() {
    super.viewDidMoveToWindow()
    if let transcriptScrolled { NotificationCenter.default.removeObserver(transcriptScrolled) }
    transcriptScrolled = nil
    if let clip = transcriptClip {
      transcriptScrolled = NotificationCenter.default.addObserver(
        forName: NSView.boundsDidChangeNotification, object: clip, queue: .main
      ) { [weak self] _ in
        MainActor.assumeIsolated { self?.updateCopyButton() }
      }
    }
    updateCopyButton()
  }

  /// The transcript's own clip view, whose bounds move as it scrolls.
  private var transcriptClip: NSClipView? {
    guard window != nil else { return nil }
    var view = superview
    while let current = view, !(current is TranscriptScrollView) { view = current.superview }
    return (view as? NSScrollView)?.contentView
  }

  private func copyCode() {
    // A table lays its rows out on line separators; the pasteboard gets real newlines.
    TranscriptSystem.copy(content.string.replacingOccurrences(of: TranscriptMarkdown.lineSeparator, with: "\n"))
    MacTelemetry.capture(.codeCopied(surface: .chat))
  }

  // MARK: Measuring

  static func naturalWidth(of text: NSAttributedString) -> CGFloat {
    ceil(TextMeasurer.size(of: text, width: nil).width) + insets.width * 2
  }

  /// Its text's lines, the padding, and a legacy scroller's height when the
  /// lines are too long for the width.
  static func height(of text: NSAttributedString, width: CGFloat) -> CGFloat {
    let natural = TextMeasurer.size(of: text, width: nil)
    var height = ceil(natural.height) + insets.height * 2
    if NSScroller.preferredScrollerStyle == .legacy, naturalWidth(of: text) > width {
      height += NSScroller.scrollerWidth(for: .regular, scrollerStyle: .legacy)
    }
    return height
  }
}

/// A code block's copy button, drawn over the block's top trailing corner as
/// the message hover bar draws its buttons; a check stands in for the icon
/// for a moment after a copy. Out of sight it is transparent rather than
/// hidden, so VoiceOver can still find and press it.
final class TranscriptCodeCopyButton: NSView {
  static let side: CGFloat = 24

  var onCopy: () -> Void = {}
  /// Drawn and clickable: the pointer is on its block.
  private(set) var isShown = false
  private let icon = NSImageView()
  private var restore: DispatchWorkItem?

  override init(frame: NSRect) {
    super.init(frame: frame)
    alphaValue = 0
    wantsLayer = true
    layer?.cornerRadius = 5
    layer?.borderWidth = 1
    icon.symbolConfiguration = .init(pointSize: 11, weight: .medium)
    icon.contentTintColor = TranscriptStyle.secondary
    icon.imageScaling = .scaleNone
    addSubview(icon)
    show(Icon.copy)
    toolTip = "Copy code"
    setAccessibilityElement(true)
    setAccessibilityRole(.button)
    setAccessibilityLabel("Copy code")
    addTrackingArea(NSTrackingArea(rect: .zero, options: [.cursorUpdate, .activeInActiveApp, .inVisibleRect], owner: self))
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override var isFlipped: Bool { true }

  override func layout() {
    super.layout()
    icon.frame = bounds
  }

  override var wantsUpdateLayer: Bool { true }

  override func updateLayer() {
    layer?.backgroundColor = TranscriptStyle.codeCopyBackground.cgColor
    layer?.borderColor = TranscriptStyle.codeBlockBorder.cgColor
  }

  func setShown(_ shown: Bool) {
    guard shown != isShown else { return }
    isShown = shown
    alphaValue = shown ? 1 : 0
  }

  /// Out of sight, clicks fall through to the code underneath.
  override func hitTest(_ point: NSPoint) -> NSView? {
    isShown ? super.hitTest(point) : nil
  }

  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

  override func cursorUpdate(with event: NSEvent) {
    if isShown { NSCursor.pointingHand.set() }
  }

  /// Taken here, so a press never starts a text selection in the block underneath.
  override func mouseDown(with event: NSEvent) {}

  override func mouseUp(with event: NSEvent) {
    if bounds.contains(convert(event.locationInWindow, from: nil)) { press() }
  }

  override func accessibilityPerformPress() -> Bool {
    press()
    return true
  }

  private func press() {
    onCopy()
    show(Icon.check)
    restore?.cancel()
    let work = DispatchWorkItem { [weak self] in self?.show(Icon.copy) }
    restore = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5, execute: work)
  }

  private func show(_ symbol: String) {
    icon.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
  }
}
