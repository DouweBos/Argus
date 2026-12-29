import ArgusKit
import SwiftUI
import WidgetKit

/// A custom widget's content at one OS widget size: its resolved layout, or the
/// placeholder for where it stands. No background: the Home Screen widget sets
/// its container's, and the app's previews draw `WidgetPalette.surface` under it.
public struct CustomWidgetRenderer: View {
  let title: String
  let view: ArgusProtocol.WidgetView?
  let accent: ArgusProtocol.WidgetAccent
  let sizes: [ArgusProtocol.WidgetSize]
  let size: ArgusProtocol.WidgetSize
  let status: ArgusProtocol.WidgetStatus
  let stale: Bool
  let rowLinks: Bool
  let now: Date

  /// `rowLinks`: each list row opens its own link, which only the Home Screen
  /// widget does at medium and large. `stale`: what it shows is old, so it dims.
  public init(
    title: String, view: ArgusProtocol.WidgetView?, accent: ArgusProtocol.WidgetAccent, sizes: [ArgusProtocol.WidgetSize],
    size: ArgusProtocol.WidgetSize, status: ArgusProtocol.WidgetStatus, stale: Bool = false,
    rowLinks: Bool = false, now: Date = Date()
  ) {
    self.title = title
    self.view = view
    self.accent = accent
    self.sizes = sizes
    self.size = size
    self.status = status
    self.stale = stale
    self.rowLinks = rowLinks
    self.now = now
  }

  public var body: some View {
    if !sizes.contains(size) {
      CustomWidgetPlaceholder(title: title, message: "This widget has no \(size.rawValue) layout")
    } else if let view {
      WidgetNodeView(node: view, context: .init(size: size, accent: accent, rowLinks: rowLinks, now: now))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .opacity(stale ? 0.55 : 1)
        .overlay(alignment: .topTrailing) {
          if status == .failed { WarningDot() }
        }
    } else {
      CustomWidgetPlaceholder(
        title: title, message: status == .needsApproval ? "Waiting for approval in the chat" : "Not refreshed yet")
    }
  }
}

/// A widget with nothing to draw yet, or no longer there: its title over a quiet line.
public struct CustomWidgetPlaceholder: View {
  let title: String?
  let message: String

  public init(title: String?, message: String) {
    self.title = title
    self.message = message
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      if let title {
        Text(title).font(.caption.weight(.semibold)).lineLimit(2)
      }
      Spacer(minLength: 0)
      Text(message).font(.caption).foregroundStyle(.secondary).lineLimit(3)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// The last refresh failed: the values stay, with this in the corner.
struct WarningDot: View {
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Circle()
      .fill(WidgetPalette.warning(scheme: scheme))
      .frame(width: 7, height: 7)
      .accessibilityLabel("Couldn't refresh")
  }
}

struct WidgetRenderContext {
  let size: ArgusProtocol.WidgetSize
  let accent: ArgusProtocol.WidgetAccent
  let rowLinks: Bool
  let now: Date
}

/// One primitive, and its children through `AnyView`, since a view can't contain its own type.
struct WidgetNodeView: View {
  @Environment(\.colorScheme) private var scheme
  let node: ArgusProtocol.WidgetView
  let context: WidgetRenderContext

  private var accent: Color { WidgetPalette.accent(context.accent, scheme: scheme) }
  private var size: ArgusProtocol.WidgetSize { context.size }

  var body: some View {
    switch node.type {
    case .stack: stack
    case .text: text
    case .metric: metric
    case .list: WidgetListView(node: node, context: context)
    case .progress: progress
    case .sparkline: sparkline
    case .badge: WidgetBadge(text: node.text ?? node.value ?? node.label ?? "", tone: node.tone)
    case .countdown: countdown
    case .spacer: Spacer(minLength: 0)
    default: EmptyView()
    }
  }

  // MARK: Stack

  @ViewBuilder private var stack: some View {
    let children = node.children(at: size)
    let spacing = node.spacing.map { CGFloat($0) } ?? 6
    if node.axis == .horizontal {
      HStack(alignment: .top, spacing: spacing) {
        ForEach(children.indices, id: \.self) { index in
          AnyView(WidgetNodeView(node: children[index], context: context))
        }
      }
    } else {
      VStack(alignment: .leading, spacing: spacing) {
        ForEach(children.indices, id: \.self) { index in
          AnyView(WidgetNodeView(node: children[index], context: context))
            .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
    }
  }

  // MARK: Text

  private var text: some View {
    let style = node.style ?? .body
    let font: Font =
      switch style {
      case .title: .headline
      case .caption: .caption.weight(.medium)
      case .mono: .caption.monospaced()
      default: .subheadline
      }
    let lines = node.maxLines.map { max(Int($0), 1) } ?? (style == .body ? 3 : 2)
    return Text(node.text ?? "")
      .font(font)
      .foregroundStyle(node.tone != nil ? WidgetPalette.tone(node.tone, scheme: scheme) : style == .caption ? .secondary : .primary)
      .lineLimit(lines)
  }

  // MARK: Metric

  private var metric: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 3) {
        Text(node.value ?? "–")
          .font(.system(size: size == .medium ? 30 : 34, weight: .semibold, design: .rounded))
          // A tone colours the delta when there is one, else the value itself.
          .foregroundStyle(node.tone != nil && node.delta == nil ? WidgetPalette.tone(node.tone, scheme: scheme) : accent)
          .widgetAccentable()
          .contentTransition(.numericText())
        if let unit = node.unit {
          Text(unit).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
        }
        if let delta = node.delta {
          Text(delta).font(.caption.weight(.semibold)).foregroundStyle(WidgetPalette.tone(node.tone, scheme: scheme))
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.5)
      if let label = node.label {
        Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
    }
  }

  // MARK: Progress

  private var fraction: Double { min(max(node.fraction ?? 0, 0), 1) }
  private var percent: String { "\(Int((fraction * 100).rounded()))%" }

  @ViewBuilder private var progress: some View {
    if node.shape == .ring {
      let diameter: CGFloat = size == .large ? 72 : size == .medium ? 64 : 54
      HStack(spacing: 10) {
        ZStack {
          Circle().stroke(accent.opacity(0.2), lineWidth: 6)
          Circle().trim(from: 0, to: fraction)
            .stroke(accent, style: StrokeStyle(lineWidth: 6, lineCap: .round))
            .rotationEffect(.degrees(-90))
            .widgetAccentable()
          Text(percent).font(.caption.weight(.semibold)).monospacedDigit()
        }
        .frame(width: diameter, height: diameter)
        if let label = node.label {
          Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(2)
        }
      }
    } else {
      VStack(alignment: .leading, spacing: 4) {
        HStack {
          if let label = node.label {
            Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(1)
          }
          Spacer(minLength: 4)
          Text(percent).font(.caption.weight(.semibold)).monospacedDigit()
        }
        Capsule().fill(accent.opacity(0.2)).frame(height: 6)
          .overlay(alignment: .leading) {
            GeometryReader { geometry in
              Capsule().fill(accent).frame(width: max(geometry.size.width * fraction, fraction > 0 ? 6 : 0))
                .widgetAccentable()
            }
          }
      }
    }
  }

  // MARK: Sparkline

  private var sparkline: some View {
    VStack(alignment: .leading, spacing: 3) {
      if let label = node.label {
        Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      WidgetSparkline(points: node.points ?? [], color: accent)
        .frame(height: size == .large ? 52 : size == .medium ? 34 : 30)
    }
  }

  // MARK: Countdown

  private var countdown: some View {
    VStack(alignment: .leading, spacing: 0) {
      if let label = node.label {
        Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      Group {
        if let date = node.countdownDate, date > context.now {
          // The OS ticks it, so it stays right between refreshes.
          Text(date, style: .relative)
        } else {
          Text("Now")
        }
      }
      .font(.system(size: size == .small ? 20 : 24, weight: .semibold, design: .rounded))
      .foregroundStyle(accent)
      .widgetAccentable()
      .lineLimit(2)
      .minimumScaleFactor(0.6)
    }
  }
}

/// A list's rows, cut to what the size fits.
struct WidgetListView: View {
  let node: ArgusProtocol.WidgetView
  let context: WidgetRenderContext

  var body: some View {
    let rows = node.rows(at: context.size)
    VStack(alignment: .leading, spacing: context.size == .large ? 7 : 5) {
      if let label = node.label {
        Text(label).font(.caption.weight(.semibold)).foregroundStyle(.secondary).lineLimit(1)
      }
      if rows.isEmpty {
        Text(node.empty ?? "Nothing to show").font(.caption).foregroundStyle(.secondary).lineLimit(2)
      } else {
        ForEach(rows.indices, id: \.self) { index in
          let row = rows[index]
          if context.rowLinks, context.size != .small, let url = WidgetLink.custom(row.link) {
            Link(destination: url) { WidgetRowView(row: row) }
          } else {
            WidgetRowView(row: row)
          }
        }
      }
    }
  }
}

struct WidgetRowView: View {
  let row: ArgusProtocol.WidgetRow

  var body: some View {
    HStack(spacing: 6) {
      VStack(alignment: .leading, spacing: 0) {
        Text(row.title).font(.caption.weight(.medium)).lineLimit(1)
        if let caption = row.caption {
          Text(caption).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
      }
      Spacer(minLength: 4)
      if let badge = row.badge {
        // The status matters more than the end of the title.
        WidgetBadge(text: badge, tone: row.tone).layoutPriority(1)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// A status pill, in its tone.
public struct WidgetBadge: View {
  @Environment(\.colorScheme) private var scheme
  let text: String
  let tone: ArgusProtocol.WidgetTone?

  public init(text: String, tone: ArgusProtocol.WidgetTone?) {
    self.text = text
    self.tone = tone
  }

  public var body: some View {
    let color = WidgetPalette.tone(tone, scheme: scheme)
    Text(text)
      .font(.caption2.weight(.semibold))
      .lineLimit(1)
      .foregroundStyle(color)
      .padding(.horizontal, 7)
      .padding(.vertical, 2)
      .background(color.opacity(0.16), in: Capsule())
  }
}

/// A line through the points, scaled to their own min and max, over a faint fill.
struct WidgetSparkline: View {
  let points: [Double]
  let color: Color

  var body: some View {
    GeometryReader { geometry in
      let line = path(in: geometry.size)
      ZStack {
        line.closed(in: geometry.size)
          .fill(LinearGradient(colors: [color.opacity(0.25), color.opacity(0)], startPoint: .top, endPoint: .bottom))
        line.path.stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
          .widgetAccentable()
      }
    }
  }

  private struct Line {
    let path: Path
    let first: CGPoint?
    let last: CGPoint?

    func closed(in size: CGSize) -> Path {
      guard let first, let last else { return Path() }
      var closed = path
      closed.addLine(to: CGPoint(x: last.x, y: size.height))
      closed.addLine(to: CGPoint(x: first.x, y: size.height))
      closed.closeSubpath()
      return closed
    }
  }

  private func path(in size: CGSize) -> Line {
    guard points.count > 1, let low = points.min(), let high = points.max() else {
      return Line(path: Path(), first: nil, last: nil)
    }
    let span = high - low
    let inset: CGFloat = 2
    let height = max(size.height - inset * 2, 1)
    let positions = points.enumerated().map { index, value in
      CGPoint(
        x: size.width * CGFloat(index) / CGFloat(points.count - 1),
        y: inset + height * (span == 0 ? 0.5 : CGFloat(1 - (value - low) / span)))
    }
    var path = Path()
    path.addLines(positions)
    return Line(path: path, first: positions.first, last: positions.last)
  }
}
