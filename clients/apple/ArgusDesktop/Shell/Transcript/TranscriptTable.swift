import AppKit
import ArgusUI
import SwiftUI

/// The transcript list: a view-based `NSTableView` of recycled rows. A lazy
/// stack re-placed every row per scroll step and could loop until the window froze.
struct TranscriptTable: NSViewRepresentable {
  let controller: TranscriptTableController
  let agentKey: String
  let messages: [RemoteMessage]
  let top: TranscriptRow.TopState
  let footer: TranscriptRow.FooterState
  let senderName: String

  func makeNSView(context: Context) -> NSScrollView {
    controller.scrollView
  }

  func updateNSView(_ view: NSScrollView, context: Context) {
    controller.update(
      agentKey: agentKey, messages: messages, top: top, footer: footer, senderName: senderName,
      environment: context.environment)
  }

  /// Whatever it's offered. Otherwise each resize step asks Auto Layout to
  /// measure the scroll view and its table.
  func sizeThatFits(_ proposal: ProposedViewSize, nsView: NSScrollView, context: Context) -> CGSize? {
    proposal.replacingUnspecifiedDimensions(by: CGSize(width: 400, height: 400))
  }
}

/// A recycled row: a hosting view whose root is swapped for each row shown.
final class TranscriptCell: TranscriptHoverCell {
  static let identifier = NSUserInterfaceItemIdentifier("transcript-row")

  let host = TranscriptHostingView(rootView: AnyView(EmptyView()))
  private(set) var rowId = ""
  private(set) var revision = -1
  private(set) var environmentKey = ""
  /// The size its current content last laid out at, reported by the row itself.
  var laidOutSize: CGSize?
  var laidOutHeight: CGFloat? { laidOutSize?.height }
  /// Being laid out to be measured, which stores the height itself.
  var measuring = false

  init() {
    super.init(frame: .zero)
    identifier = Self.identifier
    // Sized by the table, never by its content's ideal size.
    host.sizingOptions = []
    host.autoresizingMask = [.width, .height]
    host.translatesAutoresizingMaskIntoConstraints = true
    addSubview(host)
  }

  required init?(coder: NSCoder) { fatalError() }

  func show(_ root: AnyView, id: String, revision: Int, environmentKey: String) {
    laidOutSize = nil
    host.rootView = root
    rowId = id
    self.revision = revision
    self.environmentKey = environmentKey
  }

  override func layout() {
    super.layout()
    host.frame = NSRect(x: 0, y: decorHeight, width: bounds.width, height: max(bounds.height - decorHeight, 0))
    layOutDecor()
  }
}

/// Takes the click that brings a background window forward, so a tool card
/// opens on the first click rather than the second.
final class TranscriptHostingView: NSHostingView<AnyView> {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

  /// What row it shows, for perf logs.
  var kind = ""

  override func layout() {
    TranscriptPerfLog.time("layout\(isHiddenOrHasHiddenAncestor ? ".staged" : "").\(kind)") { super.layout() }
  }
}

/// Code blocks, tables and diffs scroll sideways in scroll views of their own,
/// AppKit's or SwiftUI's, which swallow a vertical wheel and its momentum;
/// `takeWheel` hands a vertical gesture over any row to the transcript, unless
/// it starts over a clamped box that can scroll that way (a plan), and a
/// sideways one over a code block to that block.
final class TranscriptScrollView: NSScrollView {
  /// A wheel toward older messages, which ends following the tail.
  var onScrollUp: () -> Void = {}

  #if DEBUG
    /// Wheel events that reached the transcript, for the dev driver's fling probe.
    static var wheelsReceived = 0
  #endif

  override func scrollWheel(with event: NSEvent) {
    #if DEBUG
      Self.wheelsReceived += 1
    #endif
    if event.scrollingDeltaY > 0.5 { onScrollUp() }
    super.scrollWheel(with: event)
  }

  /// Decided on a gesture's first moving event and kept through its momentum,
  /// so a fling never changes hands when a card passes under the pointer.
  private var latched: Bool?
  /// The code block a sideways gesture started over, latched the same way.
  /// Found by geometry rather than hit-testing: a block in a hosted row sits
  /// under SwiftUI, which doesn't reliably hand it the wheel.
  private weak var sideways: TranscriptCodeBlockView?
  /// The clamped vertical box a gesture started over, latched the same way.
  private weak var nested: NSScrollView?

  func takeWheel(_ event: NSEvent) -> Bool {
    guard let window, event.window == nil || event.window === window else { return false }
    let fresh = event.phase.contains(.began) || event.phase.contains(.mayBegin)
      || (event.phase.isEmpty && event.momentumPhase.isEmpty)
    if fresh {
      latched = nil
      sideways = nil
      nested = nil
    }
    let moving = event.scrollingDeltaX != 0 || event.scrollingDeltaY != 0
    if latched == nil, moving {
      if abs(event.scrollingDeltaY) >= abs(event.scrollingDeltaX) {
        nested = nestedScroll(at: event, in: window)
        latched = nested == nil && overRow(event, in: window)
      } else {
        latched = false
        sideways = codeBlock(at: event, in: window)
      }
    }
    let take = latched ?? false
    let block = sideways
    let box = nested
    if event.momentumPhase.contains(.ended) || event.momentumPhase.contains(.cancelled)
      || (event.momentumPhase.isEmpty && event.phase.isEmpty)
    {
      latched = nil
      sideways = nil
      nested = nil
    }
    if take {
      scrollWheel(with: event)
      return true
    }
    if let box {
      Self.scrollVertically(box, with: event)
      return true
    }
    if let block {
      block.scrollSideways(with: event)
      return true
    }
    return false
  }

  /// The event's point in window coordinates: a windowless event carries a screen point.
  private func windowPoint(_ event: NSEvent, in window: NSWindow) -> NSPoint {
    event.window == nil ? window.convertPoint(fromScreen: event.locationInWindow) : event.locationInWindow
  }

  /// Inside a row, where something other than the table may take the wheel.
  private func overRow(_ event: NSEvent, in window: NSWindow) -> Bool {
    let point = windowPoint(event, in: window)
    let local = convert(point, from: nil)
    guard let table = documentView, bounds.contains(local),
      let hit = window.contentView?.superview?.hitTest(point)
    else { return false }
    return hit !== table && hit.isDescendant(of: table)
  }

  /// The code block under the event, when its lines run past its width.
  /// Nothing drawn over it is consulted: a popover or sheet is another window,
  /// which `takeWheel` already turns away, and an overlay SwiftUI draws in this
  /// one hit-tests the same as the hosted rows that made geometry necessary.
  private func codeBlock(at event: NSEvent, in window: NSWindow) -> TranscriptCodeBlockView? {
    let point = windowPoint(event, in: window)
    guard let table = documentView, bounds.contains(convert(point, from: nil)),
      let block = Self.codeBlock(in: table, at: point), block.overflows, block.canScrollSideways(event)
    else { return nil }
    return block
  }

  /// The innermost scroll view in a row under the event that overflows its
  /// height and can still move the way the event pushes it.
  private func nestedScroll(at event: NSEvent, in window: NSWindow) -> NSScrollView? {
    let point = windowPoint(event, in: window)
    guard let table = documentView, bounds.contains(convert(point, from: nil)) else { return nil }
    return Self.nestedScroll(in: table, at: point) { Self.verticalRoom($0, for: event) > 0 }
  }

  static func nestedScroll(in view: NSView, at point: NSPoint, where fits: (NSScrollView) -> Bool) -> NSScrollView? {
    for child in view.subviews.reversed() where !child.isHidden {
      guard child.bounds.contains(child.convert(point, from: nil)) else { continue }
      if let inner = nestedScroll(in: child, at: point, where: fits) { return inner }
      if let scroll = child as? NSScrollView, fits(scroll) { return scroll }
    }
    return nil
  }

  /// How far `scroll` can still move the way `event` pushes it, in points.
  private static func verticalRoom(_ scroll: NSScrollView, for event: NSEvent) -> CGFloat {
    guard let document = scroll.documentView else { return 0 }
    let clip = scroll.contentView
    let limit = max(document.frame.height - clip.bounds.height, 0)
    // From the top, whichever way the document is flipped.
    let fromTop = document.isFlipped ? clip.bounds.minY : limit - clip.bounds.minY
    return event.scrollingDeltaY > 0 ? fromTop : limit - fromTop
  }

  /// Moved here for the same reason as `TranscriptCodeBlockView.scrollSideways`.
  static func scrollVertically(_ scroll: NSScrollView, with event: NSEvent) {
    guard let document = scroll.documentView else { return }
    let clip = scroll.contentView
    // A notched wheel counts lines.
    let delta = event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 1 : 10)
    let limit = max(document.frame.height - clip.bounds.height, 0)
    let y = min(max(clip.bounds.minY + (document.isFlipped ? -delta : delta), 0), limit)
    guard y != clip.bounds.minY else { return }
    if event.phase.contains(.began) || (event.phase.isEmpty && event.momentumPhase.isEmpty) {
      scroll.flashScrollers()
    }
    clip.scroll(to: NSPoint(x: clip.bounds.minX, y: y))
    scroll.reflectScrolledClipView(clip)
  }

  static func codeBlock(in view: NSView, at point: NSPoint) -> TranscriptCodeBlockView? {
    for child in view.subviews.reversed() where !child.isHidden {
      guard child.bounds.contains(child.convert(point, from: nil)) else { continue }
      if let block = child as? TranscriptCodeBlockView { return block }
      if let block = codeBlock(in: child, at: point) { return block }
    }
    return nil
  }
}

/// Clicks land on the rows' own controls and text; the table never selects.
final class TranscriptTableView: NSTableView {
  weak var textSelection: TranscriptSelection?

  /// A click between messages drops the text selection, as in a document.
  override func mouseDown(with event: NSEvent) {
    textSelection?.clear()
    super.mouseDown(with: event)
  }

  #if DEBUG
    /// `ARGUS_TRANSCRIPT_SYNC_SCROLL`: every wheel event handled on the main
    /// thread, so a driven build can send trackpad phases in-process.
    override class var isCompatibleWithResponsiveScrolling: Bool {
      ProcessInfo.processInfo.environment["ARGUS_TRANSCRIPT_SYNC_SCROLL"] == nil
    }
  #endif
  override var acceptsFirstResponder: Bool { false }
  override func validateProposedFirstResponder(_ responder: NSResponder, for event: NSEvent?) -> Bool { true }

  /// No overdraw: AppKit's default prepares dozens of rows at once, and a
  /// hosted row is a SwiftUI layout. Rows ahead are measured by the controller.
  override func prepareContent(in rect: NSRect) {
    super.prepareContent(in: rect.intersection(visibleRect))
  }
}

/// A text-only message as plain AppKit: the same message view the hosted rows
/// use, laid out by the table, so the tallest rows cost no SwiftUI layout.
final class TranscriptTextCell: TranscriptHoverCell {
  static let identifier = NSUserInterfaceItemIdentifier("transcript-text")

  let text = TranscriptMessageTextView()
  private(set) var rowId = ""
  private(set) var revision = -1
  private(set) var environmentKey = ""
  init() {
    super.init(frame: .zero)
    identifier = Self.identifier
    addSubview(text)
  }

  required init?(coder: NSCoder) { fatalError() }

  override var isFlipped: Bool { true }

  func show(
    _ content: TranscriptRendered, unit: String, id: String, revision: Int, environmentKey: String, tip: String
  ) {
    rowId = id
    self.revision = revision
    self.environmentKey = environmentKey
    self.tip = tip.isEmpty ? nil : tip
    text.setContent(content, unit: unit)
    needsLayout = true
  }

  override func layout() {
    super.layout()
    text.frame = Self.textFrame(in: bounds, reserve: reserve, top: decorHeight)
    layOutDecor()
  }

  /// The hosted rows' column (`ReadingColumn`), below the row's day divider and
  /// header, with the space between rows below.
  static func textFrame(in bounds: NSRect, reserve: CGFloat, top: CGFloat = 0) -> NSRect {
    let column = ReadingColumn.frame(in: bounds.width, reserve: reserve)
    let width = max((column.width * 2).rounded(.down) / 2, 1)
    return NSRect(x: column.x, y: top, width: width, height: max(bounds.height - top - TranscriptRow.spacing, 0))
  }

  static func height(of content: TranscriptRendered, width: CGFloat, reserve: CGFloat) -> CGFloat {
    let column = textFrame(in: NSRect(x: 0, y: 0, width: width, height: 0), reserve: reserve)
    return ceil(TranscriptMessageTextView.height(of: content, width: column.width)) + TranscriptRow.spacing
  }
}

/// A row that shows its message's hover bar while the pointer is on it, at
/// the top of the part on screen: a long message's top is often far above.
class TranscriptHoverCell: NSTableCellView {
  /// What the reading column keeps clear of at the trailing edge.
  var reserve: CGFloat = 0 {
    didSet { if reserve != oldValue { needsLayout = true } }
  }
  /// What the bar acts on, when the row is one message with text.
  var hover: (message: RemoteMessage, model: TranscriptModel, environment: EnvironmentValues)? {
    didSet { if hover == nil { hoverBar.hide() } }
  }
  private(set) lazy var hoverBar = TranscriptHoverBarHost(cell: self)
  /// Shown as the tooltip while the pointer is on the row only: AppKit
  /// re-evaluates every view's tooltip on each scrolled frame.
  var tip: String? {
    didSet { if toolTip != nil { toolTip = tip } }
  }

  override init(frame: NSRect) {
    super.init(frame: frame)
    addTrackingArea(
      NSTrackingArea(
        rect: .zero, options: [.mouseEnteredAndExited, .mouseMoved, .activeInActiveApp, .inVisibleRect],
        owner: self))
  }

  required init?(coder: NSCoder) { fatalError() }

  override var isFlipped: Bool { true }

  override func mouseEntered(with event: NSEvent) { follow(event) }
  override func mouseMoved(with event: NSEvent) { follow(event) }
  override func mouseExited(with event: NSEvent) { leave() }

  /// Leaving the window never sends an exit; a tip left set would show wherever it lands next.
  override func viewWillMove(toWindow newWindow: NSWindow?) {
    super.viewWillMove(toWindow: newWindow)
    if newWindow == nil { leave() }
  }

  /// Tracking areas fire under whatever covers the row (the sidebar, the
  /// palette), so the tip and bar only show while the row is what's under the pointer.
  private func follow(_ event: NSEvent) {
    // The row spans the transcript; only its reading column counts as on it.
    let column = TranscriptTextCell.textFrame(in: bounds, reserve: reserve)
    let x = convert(event.locationInWindow, from: nil).x
    // A continuation's time shows in the gutter before it, and stays while the pointer is on it.
    let start = gutterTime == nil ? column.minX : max(0, column.minX - TranscriptGutterTime.width - 8)
    guard (start...column.maxX).contains(x),
      window?.contentView?.superview?.hitTest(event.locationInWindow)?.isDescendant(of: self) == true
    else {
      return leave()
    }
    if toolTip != tip { toolTip = tip }
    showHoverBar()
    showGutterTime()
  }

  private func leave() {
    toolTip = nil
    hoverBar.hide()
    gutterLabel?.isHidden = true
  }

  override func prepareForReuse() {
    super.prepareForReuse()
    toolTip = nil
    hoverBar.hide()
    gutterLabel?.isHidden = true
  }

  // MARK: Time

  /// The day divider and header line above the message, if it has them.
  var decor: TranscriptRowDecor? {
    didSet {
      guard decor != oldValue else { return }
      gutterLabel?.isHidden = true
      showDecor()
    }
  }
  /// How tall `decor` draws, set with it by the controller.
  var decorHeight: CGFloat = 0 {
    didSet { if decorHeight != oldValue { needsLayout = true } }
  }
  /// The environment the decor's SwiftUI draws in.
  var decorEnvironment = EnvironmentValues()
  private var decorHost: NSHostingView<AnyView>?
  private var gutterLabel: NSTextField?
  private var gutterTime: TranscriptRowDecor.Stamp? { decor?.gutter }

  private func showDecor() {
    guard let decor, decor.header != nil || decor.day != nil else {
      decorHost?.isHidden = true
      return
    }
    let root = AnyView(TranscriptDecorView(decor: decor).environment(\.self, decorEnvironment))
    let host = decorHost ?? NSHostingView(rootView: root)
    host.rootView = root
    host.sizingOptions = []
    if host.superview !== self { addSubview(host) }
    host.isHidden = false
    decorHost = host
    needsLayout = true
  }

  func layOutDecor() {
    decorHost?.frame = NSRect(x: 0, y: 0, width: bounds.width, height: decorHeight)
  }

  /// Slack's continuation time: in the leading gutter, level with the first line.
  private func showGutterTime() {
    guard let stamp = gutterTime else { return }
    let label = gutterLabel ?? TranscriptGutterTime.makeLabel()
    if label.superview !== self { addSubview(label) }
    label.stringValue = stamp.time
    label.toolTip = stamp.full
    var column = TranscriptTextCell.textFrame(in: bounds, reserve: reserve, top: decorHeight)
    if stamp.trailing, let hover, let text = hover.model.text(for: hover.message) {
      // Your own bubble hugs the trailing edge; its gutter is just before it.
      column.origin.x = column.maxX - TranscriptMessageRow.bubbleWidth(of: text, in: column.width, quoted: hover.message.quote != nil)
    }
    let width = TranscriptGutterTime.width
    label.frame = NSRect(
      x: max(0, column.minX - width - 8), y: column.minY + (stamp.trailing ? 8 : 0) + 2, width: width, height: 16)
    label.isHidden = false
    gutterLabel = label
  }

  private func showHoverBar() {
    guard let hover else { return }
    var frame = TranscriptTextCell.textFrame(in: bounds, reserve: reserve, top: decorHeight)
    frame.origin.y = max(frame.minY, visibleRect.minY + 4)
    // Your own message's bubble hugs the right edge; the bar sits beside it, not on it.
    if hover.message.role == .user, let text = hover.model.text(for: hover.message) {
      frame.size.width -=
        TranscriptMessageRow.bubbleWidth(of: text, in: frame.width, quoted: hover.message.quote != nil) + 6
    }
    hoverBar.show(hover.message, model: hover.model, environment: hover.environment, in: frame)
  }
}
