import AppKit
import ArgusCore
import ArgusUI
import SwiftUI

/// What a row draws for time besides its message (spec/composites/transcript-time.md):
/// the day divider above a day's first message, the sender-and-time header on
/// a run's first message, and a continuation's time in the gutter on hover.
struct TranscriptRowDecor: Equatable {
  var day: String?
  var header: Header?
  var gutter: Stamp?

  struct Header: Equatable {
    /// Nil in a chat between you and the agent alone.
    var name: String?
    var stamp: Stamp
  }

  struct Stamp: Equatable {
    var time: String
    /// The tooltip: the full date and time.
    var full: String
    /// Your own message, whose bubble sits at the trailing edge.
    var trailing: Bool
  }

  /// Which of its parts take height; the gutter floats.
  var shape: String { "\(day != nil)|\(header != nil)|\(header?.name != nil)" }

  var isEmpty: Bool { day == nil && header == nil && gutter == nil }
}

/// The day divider and header line, in the reading column above a message.
struct TranscriptDecorView: View {
  @Environment(\.theme) private var theme
  let decor: TranscriptRowDecor

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let day = decor.day {
        DayDivider(label: day).padding(.bottom, decor.header == nil ? 10 : 14)
      }
      if let header = decor.header {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          if let name = header.name {
            Text(name)
              .font(.scaled(size: 12, weight: .semibold))
              .foregroundStyle(theme.text)
          }
          Text(header.stamp.time)
            .font(.scaled(size: 11))
            .foregroundStyle(theme.textMuted)
            .help(header.stamp.full)
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: header.stamp.trailing ? .trailing : .leading)
        .padding(.bottom, 6)
      }
    }
    .fixedSize(horizontal: false, vertical: true)
    .readingColumn()
  }
}

/// A continuation's time, shown in the leading gutter while the row is hovered.
enum TranscriptGutterTime {
  static let width: CGFloat = 64

  @MainActor
  static func makeLabel() -> NSTextField {
    let label = NSTextField(labelWithString: "")
    label.font = .systemFont(ofSize: 11 * TextScale.shared.factor)
    label.textColor = .tertiaryLabelColor
    label.alignment = .right
    label.lineBreakMode = .byClipping
    label.isHidden = true
    return label
  }
}

/// The day the reader is scrolling through, pinned over the top of the transcript.
@MainActor @Observable
final class StickyDay {
  var label: String?
  /// Pushed up by the next day's divider as it reaches the top.
  var offset: CGFloat = 0

  /// The reader is scrolling, or stopped less than `StickyDayLabel.idleDelay` ago.
  var scrolling = false
  @ObservationIgnored private var hide: Task<Void, Never>?

  static let height: CGFloat = 24
  static let inset: CGFloat = 8

  /// A scroll the reader made: shows the label, and hides it once they stop.
  func noteScroll() {
    if !scrolling { scrolling = true }
    hide?.cancel()
    hide = Task { [weak self] in
      try? await Task.sleep(for: StickyDayLabel.idleDelay)
      if !Task.isCancelled { self?.scrolling = false }
    }
  }

  func reset() {
    hide?.cancel()
    label = nil
    scrolling = false
  }
}

struct StickyDayOverlay: View {
  @Environment(\.stickyDayAlwaysShown) private var alwaysShown
  let sticky: StickyDay

  var body: some View {
    if let label = sticky.label {
      StickyDayLabel(label: label)
        .frame(height: StickyDay.height)
        .padding(.top, StickyDay.inset)
        .offset(y: sticky.offset)
        .transaction { $0.animation = nil }
        .opacity(sticky.scrolling || alwaysShown ? 1 : 0)
        .animation(StickyDayLabel.fade, value: sticky.scrolling)
        .allowsHitTesting(false)
    }
  }
}

// MARK: - Controller

extension TranscriptTableController {
  /// The day labels, as of now.
  var now: Date { Date() }

  /// Works out which messages start a day or a run; returns the ids whose marks changed.
  func refreshMarks() -> Set<String> {
    var items: [TranscriptTime.Item] = []
    items.reserveCapacity(segments.segments.count)
    for index in segments.segments.indices {
      if case .message(let message) = segments.item(at: index) {
        items.append(TranscriptTime.item(message))
      } else {
        items.append(.activity)
      }
    }
    let next = TranscriptTime.marks(items)
    var changed = Set<String>()
    for (id, mark) in next where marks[id].map({ $0 != mark }) ?? false { changed.insert(id) }
    marks = next
    let names = TranscriptTime.hasThirdParty(segments.messages)
    if names != namesSenders {
      namesSenders = names
      changed.formUnion(next.filter(\.value.header).keys)
    }
    return changed
  }

  /// The streamed reply is the agent's, as of when it started.
  func markDraft(startedAt: Double) -> TranscriptTime.Mark? {
    // The last dated message settles both the day and the run the reply joins.
    let last = segments.messages.reversed().lazy.map(TranscriptTime.item).first {
      if case .message(_, _, .some) = $0 { true } else { false }
    }
    let items = [last, .message(id: Self.draftId, sender: "agent", timestamp: startedAt)].compactMap { $0 }
    return TranscriptTime.marks(items)[Self.draftId]
  }

  func decor(_ index: Int) -> TranscriptRowDecor? {
    let mark: TranscriptTime.Mark?
    let timestamp: Double?
    var trailing = false
    var name: String? = senderName
    var continues = true
    if isDraft(index), let draft {
      mark = draft.mark
      timestamp = draft.startedAt
    } else if case .segment(.single(let message)) = row(index) {
      mark = marks[message.id]
      timestamp = message.timestamp
      trailing = message.role == .user
      name = TranscriptTime.senderName(message, agent: senderName)
      if case .message = TranscriptTime.item(message) {} else { continues = false }
    } else {
      return nil
    }
    guard let mark else { return nil }
    var decor = TranscriptRowDecor()
    decor.day = mark.day.map { TranscriptTime.label($0, now: now) }
    if let timestamp {
      let stamp = TranscriptRowDecor.Stamp(
        time: TranscriptTime.time(timestamp), full: TranscriptTime.fullTime(timestamp), trailing: trailing)
      if mark.header {
        decor.header = .init(name: namesSenders ? name : nil, stamp: stamp)
      } else if continues, mark.day == nil {
        decor.gutter = stamp
      }
    }
    return decor.isEmpty ? nil : decor
  }

  /// How tall a row's divider and header stand; one line each, so per shape.
  func decorHeight(_ decor: TranscriptRowDecor?) -> CGFloat {
    guard let decor, decor.day != nil || decor.header != nil else { return 0 }
    if let known = decorHeights[decor.shape] { return known }
    decorSizer.rootView = AnyView(TranscriptDecorView(decor: decor).environment(\.self, environment))
    let size = decorSizer.sizeThatFits(in: CGSize(width: width, height: .greatestFiniteMagnitude))
    let height = size.height.isFinite ? ceil(size.height) : 0
    decorHeights[decor.shape] = height
    return height
  }

  func decorHeight(_ index: Int) -> CGFloat { decorHeight(decor(index)) }

  func apply(decor: TranscriptRowDecor?, to cell: TranscriptHoverCell) {
    cell.decorEnvironment = environment
    cell.decorHeight = decorHeight(decor)
    cell.decor = decor
  }

  /// Row indices of the given message ids.
  func indices(of ids: Set<String>) -> IndexSet {
    guard !ids.isEmpty else { return [] }
    var found = IndexSet()
    for (index, segment) in segments.segments.enumerated() {
      if case .single(let message) = segment, ids.contains(message.id) { found.insert(index + 1) }
    }
    return found
  }

  // MARK: Midnight

  /// "Today" turns into "Yesterday" at midnight, without a reload.
  func scheduleMidnight() {
    midnight?.invalidate()
    let fire = TranscriptTime.nextMidnight(after: now)
    let timer = Timer(fire: fire.addingTimeInterval(1), interval: 0, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.midnightPassed() }
    }
    RunLoop.main.add(timer, forMode: .common)
    midnight = timer
  }

  private func midnightPassed() {
    let ids = Set(marks.filter { $0.value.day != nil }.keys)
    let changed = indices(of: ids)
    for index in changed { revisions[id(index), default: 0] += 1 }
    for index in changed { configureVisibleCell(index) }
    updateSticky()
    scheduleMidnight()
  }

  // MARK: Sticky

  /// The label of the day at the top of the screen, once its own divider has
  /// scrolled under the top, pushed away by the next day's divider.
  func updateSticky() {
    let clip = scrollView.contentView.bounds
    let top = table.row(at: NSPoint(x: 1, y: clip.minY))
    guard top >= 1, top < rowCount else { return setSticky(nil, 0) }
    var index = top
    while index >= 1, dayMark(index) == nil { index -= 1 }
    guard index >= 1, let day = dayMark(index), table.rect(ofRow: index).minY < clip.minY else {
      return setSticky(nil, 0)
    }
    let visible = table.rows(in: clip)
    var offset: CGFloat = 0
    let end = min(visible.location + visible.length, rowCount)
    if top + 1 < end {
      for next in (top + 1)..<end where dayMark(next) != nil {
        let room = table.rect(ofRow: next).minY - clip.minY
        offset = min(0, room - StickyDay.height - StickyDay.inset)
        break
      }
    }
    setSticky(TranscriptTime.label(day, now: now), offset)
  }

  private func setSticky(_ label: String?, _ offset: CGFloat) {
    if sticky.label != label { sticky.label = label }
    if sticky.offset != offset { sticky.offset = offset }
  }

  private func dayMark(_ index: Int) -> TranscriptTime.Day? {
    guard case .segment(.single(let message)) = row(index) else { return nil }
    return marks[message.id]?.day
  }
}
