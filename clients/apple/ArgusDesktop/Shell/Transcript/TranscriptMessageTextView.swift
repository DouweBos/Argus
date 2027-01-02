import AppKit
import ArgusUI
import SwiftUI

/// One message's text: its prose runs as wrapping text views and each fenced
/// block as a box of its own that scrolls sideways, stacked top to bottom.
/// Plain text cells and hosted rows both draw a message with this, so they
/// lay it out, select and find in it the same way.
final class TranscriptMessageTextView: NSView {
  override var isFlipped: Bool { true }

  weak var links: TranscriptLinkHandler? {
    didSet { for view in textViews { view.links = links } }
  }
  weak var selection: TranscriptSelection? {
    didSet { for view in textViews { view.selection = selection } }
  }

  /// The message's own actions, which its text's right-click menu leads with.
  var messageMenu: (@MainActor () -> [NSMenuItem])?

  private(set) var rendered: TranscriptRendered?
  private var unit: String?
  private var proseViews: [TranscriptProseView] = []
  private var codeViews: [TranscriptCodeBlockView] = []
  private var diagramViews: [TranscriptDiagramView] = []
  private var imageViews: [TranscriptImageLineView] = []
  /// For image lines: the agent and the pane's environment. Without it they hold their placeholder's height, empty.
  var imageContext: TranscriptImageContext? {
    didSet { if let rendered, !rendered.images.isEmpty { rebuild(rendered) } }
  }
  /// The part views in order, prose or code.
  private var partViews: [NSView] = []
  var lastReveal = 0

  /// Between a prose run and a block, as the desktop spaces its paragraphs.
  static let gap: CGFloat = 8

  /// Every text view, in reading order.
  var textViews: [TranscriptNSTextView] {
    partViews.compactMap(Self.textView(of:))
  }

  /// A diagram has none: it's a picture.
  private static func textView(of view: NSView) -> TranscriptNSTextView? {
    (view as? TranscriptProseView)?.text ?? (view as? TranscriptCodeBlockView)?.text
  }

  func setContent(_ rendered: TranscriptRendered, unit: String?) {
    if rendered !== self.rendered {
      self.rendered = rendered
      rebuild(rendered)
    }
    self.unit = unit
    for (view, offset) in zip(partViews, rendered.offsets) {
      Self.textView(of: view)?.setUnit(unit, base: offset, messageLength: rendered.length)
    }
    needsLayout = true
  }

  /// A diagram drew: its part takes its own height now.
  @objc private func diagramRendered() {
    guard !diagramViews.isEmpty else { return }
    needsLayout = true
  }

  /// Reuses this view's part views, so a restreamed message keeps its text views.
  private func rebuild(_ rendered: TranscriptRendered) {
    var prose = 0
    var code = 0
    var diagram = 0
    var image = 0
    var views: [NSView] = []
    for part in rendered.parts {
      switch part {
      case .prose(let text):
        if prose == proseViews.count {
          let view = TranscriptProseView()
          view.text.links = links
          view.text.selection = selection
          proseViews.append(view)
        }
        proseViews[prose].setContent(text)
        views.append(proseViews[prose])
        prose += 1
      case .code(_, let text):
        if code == codeViews.count {
          let view = TranscriptCodeBlockView()
          view.text.links = links
          view.text.selection = selection
          codeViews.append(view)
        }
        codeViews[code].setContent(text)
        views.append(codeViews[code])
        code += 1
      case .diagram(let source):
        if diagram == diagramViews.count {
          if diagramViews.isEmpty {
            NotificationCenter.default.addObserver(
              self, selector: #selector(diagramRendered), name: MermaidRenderer.didRender, object: nil)
          }
          diagramViews.append(TranscriptDiagramView())
        }
        diagramViews[diagram].setContent(source)
        views.append(diagramViews[diagram])
        diagram += 1
      case .images(let images, _):
        if image == imageViews.count { imageViews.append(TranscriptImageLineView()) }
        imageViews[image].setContent(images, siblings: rendered.images, context: imageContext)
        views.append(imageViews[image])
        image += 1
      }
    }
    for view in partViews where !views.contains(where: { $0 === view }) { view.removeFromSuperview() }
    for view in views where view.superview !== self { addSubview(view) }
    partViews = views
  }

  override func layout() {
    super.layout()
    guard let rendered else { return }
    var y: CGFloat = 0
    for (index, (part, view)) in zip(rendered.parts, partViews).enumerated() {
      if index > 0 { y += Self.gap }
      let height = Self.height(of: part, width: bounds.width, images: imageContext)
      view.frame = NSRect(x: 0, y: y, width: bounds.width, height: height)
      y += height
    }
  }

  // MARK: Measuring

  static func height(of rendered: TranscriptRendered, width: CGFloat, images: TranscriptImageContext? = nil) -> CGFloat {
    let parts = rendered.parts.map { height(of: $0, width: width, images: images) }
    return parts.reduce(0, +) + gap * CGFloat(max(parts.count - 1, 0))
  }

  static func height(
    of part: TranscriptRendered.Part, width: CGFloat, images context: TranscriptImageContext? = nil
  ) -> CGFloat {
    switch part {
    case .prose(let text):
      return ceil(TextMeasurer.size(of: text, width: max(width, 1)).height)
    case .code(_, let text):
      return TranscriptCodeBlockView.height(of: text, width: width)
    case .diagram(let source):
      return MainActor.assumeIsolated { TranscriptDiagramView.height(of: source, width: width) }
    case .images(let images, _):
      return MainActor.assumeIsolated {
        AgentImageLayout.height(of: images, agentKey: context?.agentKey ?? "", cache: context?.cache, width: width)
      }
    }
  }

  /// What SwiftUI asks of a hosted message: the proposed width when filling,
  /// else the widest line it wraps to.
  static func size(
    of rendered: TranscriptRendered, forWidth proposed: CGFloat?, fills: Bool, images: TranscriptImageContext? = nil
  ) -> CGSize {
    guard let proposed, proposed.isFinite else {
      guard !fills else { return CGSize(width: 10_000, height: 0) }
      let widths = rendered.parts.map { part -> CGFloat in
        switch part {
        case .prose(let text): TextMeasurer.size(of: text, width: nil).width
        case .code(_, let text): TranscriptCodeBlockView.naturalWidth(of: text)
        case .diagram, .images: 10_000
        }
      }
      return CGSize(width: widths.max() ?? 0, height: 0)
    }
    let width = (proposed * 2).rounded(.down) / 2
    // A hugging bubble proposes its text's own width, which for a short word is under the floor.
    guard width >= 24 || (width > 0 && !fills && size(of: rendered, forWidth: nil, fills: false).width <= width) else {
      return CGSize(width: max(proposed, 0), height: 0)
    }
    let used: CGFloat
    if fills {
      used = width
    } else {
      used = rendered.parts.map { part -> CGFloat in
        switch part {
        case .prose(let text): TextMeasurer.size(of: text, width: width).width
        case .code(_, let text): min(TranscriptCodeBlockView.naturalWidth(of: text), width)
        case .diagram, .images: width
        }
      }.max() ?? 0
    }
    return CGSize(width: used, height: height(of: rendered, width: width, images: images))
  }

  // MARK: Find

  func setHighlights(_ ranges: [NSRange], current: NSRange?) {
    for view in textViews { view.setHighlights(ranges, current: current) }
  }

  func reveal(_ range: NSRange) {
    for view in textViews where view.reveal(range) { return }
  }
}

/// A prose run's text view in a scroll view of its own that never scrolls. A
/// TextKit 2 view re-lays out its viewport whenever its enclosing scroll view
/// moves; inside the transcript's, that was every text on screen, every frame.
final class TranscriptProseView: NSScrollView {
  let text = TranscriptNSTextView.make()

  init() {
    super.init(frame: .zero)
    drawsBackground = false
    hasVerticalScroller = false
    hasHorizontalScroller = false
    verticalScrollElasticity = .none
    horizontalScrollElasticity = .none
    text.autoresizingMask = [.width]
    documentView = text
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  func setContent(_ content: NSAttributedString) {
    text.setContent(content)
  }

  /// Nothing to scroll here: the wheel belongs to the transcript.
  override func scrollWheel(with event: NSEvent) {
    nextResponder?.scrollWheel(with: event)
  }

  override func layout() {
    super.layout()
    if text.frame.size != bounds.size { text.frame = NSRect(origin: .zero, size: bounds.size) }
  }
}

/// A hosted row's message text.
struct TranscriptMessageText: NSViewRepresentable {
  /// Compared by identity: the render cache hands back the same instance
  /// until the message changes, so an unchanged row never resets its storage.
  let rendered: TranscriptRendered
  let unit: String?
  var highlights: [NSRange] = []
  var current: NSRange?
  /// Bumped when find moves onto a match here, to scroll that line into view.
  var revealToken = 0
  /// Take the whole proposed width rather than hugging the longest line.
  var fills = true
  /// Diagrams drawn so far, for a message holding one: a change asks SwiftUI for the size again.
  var diagramsDrawn = 0
  /// The agent whose message this is, for the lines of images it shows.
  var agentKey: String?
  /// `ChatImageCache.localRevision` for a message with image lines: a change asks SwiftUI for the size again.
  var imagesChanged = 0
  var onRevealed: (Int) -> Void = { _ in }
  var messageMenu: (@MainActor () -> [NSMenuItem])?

  @Environment(\.transcriptLinks) private var links
  @Environment(\.transcriptSelection) private var selection
  @Environment(HostStore.self) private var host: HostStore?

  private func imageContext(_ environment: EnvironmentValues) -> TranscriptImageContext? {
    guard let agentKey, !rendered.images.isEmpty else { return nil }
    return TranscriptImageContext(agentKey: agentKey, environment: environment, cache: host?.chatImages)
  }

  func makeNSView(context: Context) -> TranscriptMessageTextView {
    TranscriptMessageTextView()
  }

  func updateNSView(_ view: TranscriptMessageTextView, context: Context) {
    if view.links !== links { view.links = links }
    if view.selection !== selection { view.selection = selection }
    view.messageMenu = messageMenu
    view.setContent(rendered, unit: unit)
    if let context = imageContext(context.environment) { view.imageContext = context }
    view.setHighlights(highlights, current: current)
    if revealToken != 0, revealToken != view.lastReveal, let current {
      view.lastReveal = revealToken
      view.reveal(current)
      let token = revealToken
      DispatchQueue.main.async { onRevealed(token) }
    }
  }

  func sizeThatFits(_ proposal: ProposedViewSize, nsView: TranscriptMessageTextView, context: Context) -> CGSize? {
    TranscriptMessageTextView.size(
      of: rendered, forWidth: proposal.width, fills: fills, images: imageContext(context.environment))
  }
}
