import ArgusCore
import SwiftUI

/// A phone transcript's days (spec/composites/transcript-time.md): a divider
/// before each day's first message, and the day being read pinned to the top.
/// Messages keep their own time under the bubble.
struct TranscriptDays {
  var marks: [String: TranscriptTime.Mark] = [:]

  init(_ items: [TranscriptTime.Item]) {
    marks = TranscriptTime.marks(items)
  }

  func day(_ messageId: String) -> TranscriptTime.Day? { marks[messageId]?.day }
}

/// Its message with the day divider above it, when it starts a day; reports
/// where the divider stands for the pinned label.
struct DatedRow<Content: View>: View {
  let day: TranscriptTime.Day?
  let now: Date
  @Binding var tops: [TranscriptTime.Day: CGFloat]
  @ViewBuilder let content: Content

  var body: some View {
    if let day {
      VStack(alignment: .leading, spacing: 10) {
        DayDivider(label: TranscriptTime.label(day, now: now))
          .onGeometryChange(for: CGFloat.self) { $0.frame(in: .scrollView).minY } action: { tops[day] = $0 }
        content
      }
    } else {
      content
    }
  }
}

/// The pinned label over the top of the transcript.
struct StickyDayOverlay: View {
  @Environment(\.stickyDayAlwaysShown) private var alwaysShown
  let tops: [TranscriptTime.Day: CGFloat]
  let now: Date
  /// The reader is scrolling, or stopped less than `StickyDayLabel.idleDelay` ago.
  let scrolling: Bool

  static let height: CGFloat = 32

  var body: some View {
    if let sticky = TranscriptTime.sticky(tops: tops, height: Self.height) {
      StickyDayLabel(label: TranscriptTime.label(sticky.day, now: now))
        .padding(.top, 6)
        .offset(y: sticky.offset)
        .transaction { $0.animation = nil }
        .opacity(scrolling || alwaysShown ? 1 : 0)
        .animation(StickyDayLabel.fade, value: scrolling)
        .allowsHitTesting(false)
    }
  }
}

extension View {
  /// Moves `now` on at each local midnight, so "Today" turns into "Yesterday" without a reload.
  func midnightClock(_ now: Binding<Date>) -> some View {
    task {
      while !Task.isCancelled {
        let wait = TranscriptTime.nextMidnight(after: .now).timeIntervalSinceNow + 1
        try? await Task.sleep(for: .seconds(max(wait, 1)))
        if Task.isCancelled { return }
        now.wrappedValue = .now
      }
    }
  }
}
