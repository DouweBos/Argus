import AppKit
import ArgusUI

/// A fenced block: a tinted, bordered box whose text never wraps and scrolls
/// sideways instead. The transcript hands it a sideways wheel over it, and a
/// vertical one still scrolls the transcript (`TranscriptScrollView.takeWheel`).
final class TranscriptCodeBlockView: NSView {
  static let insets = NSSize(width: 16, height: 12)

  let text = TranscriptNSTextView.make()
  private let scroll = NSScrollView()
  /// Measured rather than `text.textStorage`: the measurer caches by identity,
  /// and the storage is one object for every string a streamed block grows through.
  private var content = NSAttributedString()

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
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  func setContent(_ content: NSAttributedString) {
    self.content = content
    text.setContent(content)
    needsLayout = true
  }

  override func layout() {
    super.layout()
    scroll.frame = bounds
    let natural = TextMeasurer.size(of: content, width: nil)
    text.frame = NSRect(
      x: 0, y: 0, width: max(ceil(natural.width) + Self.insets.width * 2, bounds.width),
      height: ceil(natural.height) + Self.insets.height * 2)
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
