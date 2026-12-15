import ArgusCore
import ArgusKit
import SwiftUI

/// `/teammates`' column: at most this wide, centred on the canvas.
public enum TeammatesLayout {
  public static let maxWidth: CGFloat = 1040
  public static let spacing: CGFloat = 14
}

/// Cards in 1 to `maxColumns` columns at least `minWidth` wide; every card in a
/// row takes the row's tallest height, so footers line up.
public struct CardGrid: SwiftUI.Layout {
  var minWidth: CGFloat
  var maxColumns: Int
  var spacing: CGFloat

  public init(minWidth: CGFloat = 300, maxColumns: Int = 3, spacing: CGFloat = TeammatesLayout.spacing) {
    self.minWidth = minWidth
    self.maxColumns = maxColumns
    self.spacing = spacing
  }

  private func metrics(_ width: CGFloat, _ subviews: Subviews) -> (column: CGFloat, count: Int, rows: [CGFloat]) {
    let count = max(1, min(maxColumns, Int((width + spacing) / (minWidth + spacing))))
    let column = max(1, (width - spacing * CGFloat(count - 1)) / CGFloat(count))
    let rows = stride(from: 0, to: subviews.count, by: count).map { start in
      subviews[start..<min(start + count, subviews.count)]
        .map { $0.sizeThatFits(ProposedViewSize(width: column, height: nil)).height }.max() ?? 0
    }
    return (column, count, rows)
  }

  public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width ?? minWidth
    let rows = metrics(width, subviews).rows
    return CGSize(width: width, height: rows.reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1)))
  }

  public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let (column, count, rows) = metrics(bounds.width, subviews)
    var y = bounds.minY
    for (row, height) in rows.enumerated() {
      for index in row * count..<min((row + 1) * count, subviews.count) {
        let x = bounds.minX + CGFloat(index - row * count) * (column + spacing)
        subviews[index].place(
          at: CGPoint(x: x, y: y), anchor: .topLeading, proposal: ProposedViewSize(width: column, height: height))
      }
      y += height + spacing
    }
  }
}

/// "2 working now · 3 new reports · next duty at 9:00": a line on the Mac and
/// iPad, a row of chips that scrolls sideways on a phone. Each part opens what it counts.
public struct TeammatesNowStrip: View {
  public enum Style { case line, chips }

  @Environment(\.theme) private var theme
  let now: TeammatesOverview.Now
  let style: Style
  let open: (TeammatesOverview.NowPart) -> Void

  public init(now: TeammatesOverview.Now, style: Style, open: @escaping (TeammatesOverview.NowPart) -> Void) {
    self.now = now
    self.style = style
    self.open = open
  }

  public var body: some View {
    switch style {
    case .line:
      HStack(spacing: 8) {
        ForEach(Array(now.parts.enumerated()), id: \.element) { index, part in
          if index > 0 { Text("·").foregroundStyle(theme.textMuted) }
          Button { open(part) } label: {
            HStack(spacing: 6) {
              if part == .working { StatusDot(tone: .accent, pulse: true) }
              if part == .reports { StatusDot(tone: .accent) }
              Text(now.label(part)).foregroundStyle(part == .working ? theme.accent : theme.textSecondary)
            }
          }
          .buttonStyle(.argusPlain)
        }
        Spacer(minLength: 0)
      }
      .font(.scaled(.subheadline))
    case .chips:
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(now.parts, id: \.self) { part in
            Chip(label: now.label(part), icon: Self.icon(part), tone: part == .upcoming ? nil : .accent) {
              open(part)
            }
          }
        }
      }
      .scrollClipDisabled()
    }
  }

  static func icon(_ part: TeammatesOverview.NowPart) -> String {
    switch part {
    case .working: "circle.dotted.circle"
    case .reports: Icon.inbox
    case .upcoming: Icon.clock
    }
  }
}

/// Where the grid would be with no teammates but some background automations.
public struct FirstTeammateCard: View {
  @Environment(\.theme) private var theme

  public init() {}

  public var body: some View {
    HStack(spacing: 14) {
      Image(systemName: Icon.plus)
        .font(.scaled(size: 18, weight: .semibold))
        .foregroundStyle(theme.accent)
        .frame(width: 48, height: 48)
        .background(theme.accentSoft, in: .circle)
      VStack(alignment: .leading, spacing: 3) {
        Text("Add your first teammate").fontWeight(.semibold).foregroundStyle(theme.text)
        Text("An agent with a name, a memory and duties of its own, that you can talk to whenever you like.")
          .font(.scaled(.subheadline)).foregroundStyle(theme.textSecondary)
          .fixedSize(horizontal: false, vertical: true)
      }
      Spacer(minLength: 0)
    }
    .padding(14)
    .frame(maxWidth: .infinity, alignment: .leading)
    .teammateSurface()
    .contentShape(.rect)
  }
}

/// The section under the cards: up to five automations no teammate runs, and Show All.
public struct BackgroundAutomationsSection: View {
  @Environment(\.theme) private var theme
  let automations: [RemoteAutomation]
  let total: Int
  let lastRun: (String) -> RemoteAutomationRun?
  let open: (RemoteAutomation) -> Void
  let showAll: () -> Void

  /// `automations` already sorted and cut down; `total` counts them all.
  public init(
    automations: [RemoteAutomation], total: Int, lastRun: @escaping (String) -> RemoteAutomationRun?,
    open: @escaping (RemoteAutomation) -> Void, showAll: @escaping () -> Void
  ) {
    self.automations = automations
    self.total = total
    self.lastRun = lastRun
    self.open = open
    self.showAll = showAll
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        SectionHeader(title: "Background automations", count: total)
        Button("Show All", action: showAll)
          .buttonStyle(.argusPlain)
          .font(.scaled(.subheadline))
          .foregroundStyle(theme.accent)
      }
      VStack(spacing: 0) {
        ForEach(Array(automations.enumerated()), id: \.element.id) { index, automation in
          if index > 0 { Rectangle().fill(theme.borderSubtle).frame(height: 1).padding(.leading, 31) }
          Button { open(automation) } label: {
            BackgroundAutomationLine(automation: automation, lastRun: lastRun(automation.id))
          }
          .buttonStyle(.argusPlain)
        }
      }
      .teammateSurface()
    }
  }
}

/// One background automation: its last run's dot, name, trigger, and when it runs next or last ran.
struct BackgroundAutomationLine: View {
  @Environment(\.theme) private var theme
  let automation: RemoteAutomation
  let lastRun: RemoteAutomationRun?

  var body: some View {
    HStack(spacing: 10) {
      StatusDot(
        tone: AutomationRow.dotTone(automation, lastRun: lastRun?.status), pulse: automation.running,
        accessibilityLabel: lastRun.map { "Last run \($0.status.label)" })
        .frame(width: 11)
      Text(automation.name).foregroundStyle(theme.text).lineLimit(1).layoutPriority(1)
      Text(Labels.triggerLabel(automation)).foregroundStyle(theme.textSecondary).lineLimit(1)
      Spacer(minLength: 8)
      if let when {
        Text(when).font(.scaled(.footnote)).foregroundStyle(theme.textSecondary).fixedSize()
      }
    }
    .font(.scaled(.subheadline))
    .padding(.horizontal, 14)
    .padding(.vertical, 10)
    .contentShape(.rect)
  }

  /// "Next in 14h" while it is scheduled, else when it last ran.
  private var when: String? {
    if automation.running { return "Running" }
    if automation.enabled, let next = automation.nextRunAt, let until = Labels.until(next) {
      return "Next \(until)"
    }
    return (lastRun?.startedAt ?? automation.lastRunAt).map { "Ran \(Labels.timeAgo($0))" }
  }
}
