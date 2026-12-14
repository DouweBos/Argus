import SwiftUI

public enum Layout {
  /// Where a full-width control stops growing. Past this a button is just a
  /// long strip of colour, which on an iPad is most of the screen.
  public static let maxControlWidth: CGFloat = 420
  /// Where a screen's column stops growing on a wide iPad, as the Mac's Inbox.
  public static let maxReadingWidth: CGFloat = 820
}

// MARK: - Typography

public struct TitleText: View {
  @Environment(\.theme) private var theme
  let text: String
  public init(_ text: String) { self.text = text }
  public var body: some View {
    Text(text).font(.scaled(size: 19, weight: .bold)).foregroundStyle(theme.text)
  }
}

public struct BodyText: View {
  @Environment(\.theme) private var theme
  let text: String
  var lineLimit: Int?
  public init(_ text: String, lineLimit: Int? = nil) {
    self.text = text
    self.lineLimit = lineLimit
  }
  public var body: some View {
    Text(text).font(.scaled(size: 15)).foregroundStyle(theme.text).lineLimit(lineLimit)
      // Its lines in full, even where a list cell offers less height.
      .fixedSize(horizontal: false, vertical: true)
  }
}

public struct MutedText: View {
  @Environment(\.theme) private var theme
  let text: String
  var lineLimit: Int?
  public init(_ text: String, lineLimit: Int? = nil) {
    self.text = text
    self.lineLimit = lineLimit
  }
  public var body: some View {
    Text(text).font(.scaled(size: 13)).foregroundStyle(theme.textMuted).lineLimit(lineLimit)
      // Its lines in full, even where a list cell offers less height.
      .fixedSize(horizontal: false, vertical: true)
  }
}

public struct MonoText: View {
  @Environment(\.theme) private var theme
  let text: String
  var size: CGFloat = 12
  var color: Color?
  var lineLimit: Int?
  /// Paths are truncated at the head — when one is too long, the filename is
  /// the part worth keeping.
  var truncateHead = false

  public init(
    text: String,
    size: CGFloat = 12,
    color: Color? = nil,
    lineLimit: Int? = nil,
    truncateHead: Bool = false
  ) {
    self.text = text
    self.size = size
    self.color = color
    self.lineLimit = lineLimit
    self.truncateHead = truncateHead
  }

  public var body: some View {
    Text(text)
      .font(.scaled(size: size, design: .monospaced))
      .foregroundStyle(color ?? theme.textSecondary)
      .lineLimit(lineLimit)
      .truncationMode(truncateHead ? .head : .tail)
  }
}

// MARK: - Containers

/// A scrolling screen body with the standard padding and background.
public struct Screen<Content: View>: View {
  @Environment(\.theme) private var theme
  #if os(iOS)
    @Environment(\.horizontalSizeClass) private var sizeClass
  #endif
  var scroll = true
  /// Content that lays itself out in columns takes the full width instead of the reading width.
  var fullWidth = false
  @ViewBuilder var content: Content

  public init(scroll: Bool = true, fullWidth: Bool = false, @ViewBuilder content: () -> Content) {
    self.scroll = scroll
    self.fullWidth = fullWidth
    self.content = content()
  }

  public var body: some View {
    Group {
      if scroll {
        ScrollView {
          column
        }
        .scrollDismissesKeyboard(.interactively)
      } else {
        column
      }
    }
    .background(theme.bg.ignoresSafeArea())
  }

  private var column: some View {
    VStack(alignment: .leading, spacing: theme.space) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(theme.space)
      .frame(maxWidth: maxWidth)
      .frame(maxWidth: .infinity)
  }

  /// An iPad detail column is ~1000pt; cards and forms that wide stop reading as one.
  private var maxWidth: CGFloat? {
    #if os(iOS)
      sizeClass == .regular && !fullWidth ? Layout.maxReadingWidth : nil
    #else
      nil
    #endif
  }
}

public struct Card<Content: View>: View {
  @Environment(\.theme) private var theme
  var tone: Tone?
  var onTap: (() -> Void)?
  @ViewBuilder var content: Content

  public init(tone: Tone? = nil, onTap: (() -> Void)? = nil, @ViewBuilder content: () -> Content) {
    self.tone = tone
    self.onTap = onTap
    self.content = content()
  }

  public var body: some View {
    let card = VStack(alignment: .leading, spacing: 8) { content }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(theme.space)
      .cardSurface(stroke: tone?.color(theme).opacity(0.5))

    if let onTap {
      Button(action: onTap) { card }.buttonStyle(.argusPlain)
    } else {
      card
    }
  }
}

public struct SectionHeader: View {
  @Environment(\.theme) private var theme
  let title: String
  var count: Int?

  public init(title: String, count: Int? = nil) {
    self.title = title
    self.count = count
  }

  public var body: some View {
    HStack(spacing: 6) {
      Text(SectionHeader.cased(title))
        .font(SectionHeader.font)
        .foregroundStyle(theme.textMuted)
      if let count {
        Text("\(count)")
          .font(SectionHeader.font)
          .foregroundStyle(theme.textMuted.opacity(0.7))
      }
      Spacer(minLength: 0)
    }
    .padding(.top, 4)
  }

  /// iOS 26's own list headers are sentence case, so ours match them there;
  /// the Mac keeps its small caps labels.
  static func cased(_ title: String) -> String {
    #if os(iOS)
      title
    #else
      title.uppercased()
    #endif
  }

  static var font: Font {
    #if os(iOS)
      .scaled(size: 13, weight: .semibold)
    #else
      .scaled(size: 11, weight: .bold)
    #endif
  }
}

/// A labelled settings row with optional explanatory caption.
public struct Field<Content: View>: View {
  @Environment(\.theme) private var theme
  let label: String
  var caption: String?
  @ViewBuilder var content: Content

  public init(label: String, caption: String? = nil, @ViewBuilder content: () -> Content) {
    self.label = label
    self.caption = caption
    self.content = content()
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(label)
        .font(SectionHeader.font)
        .foregroundStyle(theme.textMuted)
      content
      if let caption {
        MutedText(caption)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(theme.space)
    .cardSurface()
  }
}

/// `Card` and `Field`'s surface. On iOS it's `card()`'s hairline, so a card
/// sits beside the system's list cells; the Mac keeps its 1pt outline.
private struct LegacyCardSurface: ViewModifier {
  @Environment(\.theme) private var theme
  let stroke: Color?

  func body(content: Content) -> some View {
    #if os(iOS)
      let shape = RoundedRectangle(cornerRadius: theme.radius, style: .continuous)
      let width: CGFloat = stroke == nil ? 0.5 : 1
    #else
      let shape = RoundedRectangle(cornerRadius: theme.radius)
      let width: CGFloat = 1
    #endif
    content
      .background(theme.bgSecondary)
      .clipShape(shape)
      .overlay(shape.stroke(stroke ?? theme.border, lineWidth: width))
  }
}

extension View {
  func cardSurface(stroke: Color? = nil) -> some View {
    modifier(LegacyCardSurface(stroke: stroke))
  }
}

// MARK: - Buttons

public enum ButtonTone { case primary, secondary, danger, ghost }

public struct Btn: View {
  @Environment(\.theme) private var theme
  @Environment(\.isEnabled) private var isEnabled
  let label: String
  var tone: ButtonTone = .primary
  var small = false
  var icon: String?
  /// A non-symbol icon, like a brand mark; drawn as a template.
  var image: Image?
  /// Sized to its label, for a row of buttons rather than a stack.
  var hugs = false
  /// Takes all the width it is offered, uncapped, ghost included.
  var fills = false
  /// A spinner in place of the icon while its action runs.
  var busy = false
  let action: () -> Void

  public init(
    label: String,
    tone: ButtonTone = .primary,
    small: Bool = false,
    icon: String? = nil,
    image: Image? = nil,
    hugs: Bool = false,
    fills: Bool = false,
    busy: Bool = false,
    action: @escaping () -> Void
  ) {
    self.label = label
    self.tone = tone
    self.small = small
    self.icon = icon
    self.image = image
    self.hugs = hugs
    self.fills = fills
    self.busy = busy
    self.action = action
  }

  public var body: some View {
    // The system's plain style dims a disabled label on iOS; a greyed button
    // draws its own disabled look, so it skips the Button altogether.
    if greysOut {
      face.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    } else {
      Button(action: action) { face }
        .buttonStyle(.argusPlain)
        .opacity(isEnabled ? 1 : 0.4)
    }
  }

  private var face: some View {
    HStack(spacing: 6) {
      if busy {
        ProgressView().controlSize(.small).tint(foreground)
      } else if let icon {
        Image(systemName: icon).font(.scaled(size: small ? 11 : 13, weight: .semibold))
      } else if let image {
        image.resizable().scaledToFit().frame(width: small ? 12 : 15, height: small ? 12 : 15)
      }
      Text(label).font(.scaled(size: small ? 13 : 15, weight: .semibold))
    }
    .frame(maxWidth: fills ? .infinity : tone == .ghost || hugs ? nil : Layout.maxControlWidth)
    .padding(.vertical, small ? 7 : 11)
    .padding(.horizontal, small ? 12 : 14)
    .foregroundStyle(foreground)
    .background(background)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay(
      RoundedRectangle(cornerRadius: theme.radiusSmall)
        .stroke(border, lineWidth: tone == .secondary ? 1 : 0))
    // Centre the capped button in whatever space it was given, rather than
    // letting it sit against the leading edge of a wide layout.
    .frame(maxWidth: fills || !(tone == .ghost || hugs) ? .infinity : nil, alignment: .center)
  }

  /// On iOS a disabled filled button greys out like the system's, rather than
  /// fading an accent that may be near-white to nothing.
  private var greysOut: Bool {
    #if os(iOS)
      (tone == .primary || tone == .secondary) && !isEnabled
    #else
      false
    #endif
  }

  private var foreground: Color {
    if greysOut { return theme.textMuted }
    return switch tone {
    case .primary: theme.onAccent
    case .secondary: theme.text
    case .danger: theme.error
    case .ghost: theme.textSecondary
    }
  }

  private var background: Color {
    if greysOut { return theme.bgTertiary }
    return switch tone {
    case .primary: theme.accent
    case .secondary: theme.bgTertiary
    case .danger: theme.errorSoft
    case .ghost: .clear
    }
  }

  private var border: Color {
    tone == .secondary ? theme.border : .clear
  }
}

public struct IconBtn: View {
  @Environment(\.theme) private var theme
  let systemName: String
  var label: String
  var size: CGFloat = 17
  var tint: Color?
  let action: () -> Void

  public init(
    systemName: String,
    label: String,
    size: CGFloat = 17,
    tint: Color? = nil,
    action: @escaping () -> Void
  ) {
    self.systemName = systemName
    self.label = label
    self.size = size
    self.tint = tint
    self.action = action
  }

  public var body: some View {
    Button(action: action) {
      Image(systemName: systemName)
        .font(.scaled(size: size, weight: .medium))
        .foregroundStyle(tint ?? theme.textSecondary)
        .frame(width: IconBtn.side, height: IconBtn.side)
        .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel(label)
  }

  /// A finger needs 44pt; a pointer is happy with the 32pt the Mac draws.
  #if os(iOS)
    static let side: CGFloat = 44
  #else
    static let side: CGFloat = 32
  #endif
}

// MARK: - Status and labels

public struct Badge: View {
  @Environment(\.theme) private var theme
  let label: String
  var tone: Tone = .muted

  public init(label: String, tone: Tone = .muted) {
    self.label = label
    self.tone = tone
  }

  public var body: some View {
    Text(label)
      .font(.scaled(size: 11, weight: .semibold))
      .foregroundStyle(tone.color(theme))
      // A pill never wraps; at large text it wins the width before its neighbours.
      .lineLimit(1)
      .padding(.horizontal, 7)
      .padding(.vertical, 3)
      .background(tone.soft(theme))
      .clipShape(Capsule())
      .layoutPriority(1)
  }
}

/// A capsule label, tappable with an action. An empty label beside an icon shows just the icon.
public struct Chip: View {
  @Environment(\.theme) private var theme
  let label: String
  var icon: String?
  var tone: Tone?
  var mono = false
  var action: (() -> Void)?

  public init(
    label: String,
    icon: String? = nil,
    tone: Tone? = nil,
    mono: Bool = false,
    action: (() -> Void)? = nil
  ) {
    self.label = label
    self.icon = icon
    self.tone = tone
    self.mono = mono
    self.action = action
  }

  public var body: some View {
    let content = HStack(spacing: 4) {
      if let icon {
        Image(systemName: icon).font(.scaled(size: 10, weight: .medium))
      }
      if !label.isEmpty || icon == nil {
        Text(label)
          .font(.scaled(size: 12, design: mono ? .monospaced : .default))
          .lineLimit(1)
      }
    }
    .foregroundStyle(tone?.color(theme) ?? theme.textSecondary)
    .padding(.horizontal, 9)
    .padding(.vertical, 5)
    .background(tone?.soft(theme) ?? theme.bgTertiary)
    .clipShape(Capsule())

    if let action {
      Button(action: action) { content }
        .buttonStyle(.argusPlain)
    } else {
      content
    }
  }
}

public struct Banner: View {
  @Environment(\.theme) private var theme
  let text: String
  var tone: Tone = .warning
  /// A bold lead line, for when the banner says what happened and why.
  var title: String?
  /// A trailing button, for when the banner can be acted on.
  var actionLabel: String?
  var actionTone: ButtonTone = .secondary
  var action: (() -> Void)?
  /// A close button after the action, for a banner that stays until dismissed.
  var onDismiss: (() -> Void)?
  /// Text wraps to as many lines as it needs instead of truncating beside an action.
  var wraps = false

  public init(
    text: String, tone: Tone = .warning, title: String? = nil,
    actionLabel: String? = nil, actionTone: ButtonTone = .secondary, action: (() -> Void)? = nil,
    onDismiss: (() -> Void)? = nil, wraps: Bool = false
  ) {
    self.text = text
    self.tone = tone
    self.title = title
    self.actionLabel = actionLabel
    self.actionTone = actionTone
    self.action = action
    self.onDismiss = onDismiss
    self.wraps = wraps
  }

  public var body: some View {
    // The accent stripe is an overlay, not a row in an HStack: a bare
    // Rectangle there takes whatever height it is offered, which stretches the
    // banner to fill any container that proposes one (an overlay, say).
    HStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 3) {
        if let title {
          Text(title).font(.scaled(size: 13, weight: .semibold)).foregroundStyle(tone.color(theme))
        }
        if wraps {
          // Not fixedSize: measured at a window's minimum width that wraps a character a line.
          Text(text).font(.scaled(size: 13)).foregroundStyle(theme.text).lineLimit(2...5)
        } else {
          Text(text).font(.scaled(size: 13)).foregroundStyle(theme.text)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if let actionLabel, let action {
        Btn(label: actionLabel, tone: actionTone, small: true, action: action).fixedSize()
      }
      if let onDismiss {
        IconBtn(systemName: "xmark", label: "Dismiss", size: 12, action: onDismiss)
          .frame(width: 24, height: 24)
      }
    }
    .padding(10)
    .padding(.leading, 3)
    .background(tone.soft(theme))
    .overlay(alignment: .leading) {
      Rectangle().fill(tone.color(theme)).frame(width: 3)
    }
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
  }
}

public struct StatusDot: View {
  @Environment(\.theme) private var theme
  var tone: Tone
  var pulse = false
  /// What the colour means, for VoiceOver; without one the dot is decoration.
  var label: String?
  @State private var faded = false

  public init(tone: Tone, pulse: Bool = false, accessibilityLabel label: String? = nil) {
    self.tone = tone
    self.pulse = pulse
    self.label = label
  }

  public var body: some View {
    Circle()
      .fill(tone.color(theme))
      .frame(width: 7, height: 7)
      // Scoped to opacity: an unscoped repeatForever also loops the layout
      // that settles on appear, bouncing the dot between positions.
      .animation(pulse ? .easeInOut(duration: 0.7).repeatForever(autoreverses: true) : nil) {
        $0.opacity(pulse && faded ? 0.3 : 1)
      }
      .onAppear { if pulse { faded = true } }
      .accessibilityHidden(label == nil)
      .accessibilityLabel(label ?? "")
  }
}

/// A pane with nothing to show, centred in all the room it's given. Inside a
/// scroll view or list it only gets its own height, so put it over one with
/// `.emptyState(when:)` instead.
public struct EmptyState<Actions: View>: View {
  let icon: String
  let title: String
  let body_: String?
  /// An error worth copying: its body can be selected.
  let selectable: Bool
  let actions: Actions

  public init(
    icon: String, title: String, body: String? = nil, selectable: Bool = false,
    @ViewBuilder actions: () -> Actions
  ) {
    self.icon = icon
    self.title = title
    self.body_ = body
    self.selectable = selectable
    self.actions = actions()
  }

  public var body: some View {
    ContentUnavailableView {
      Label(title, systemImage: icon)
    } description: {
      if let body_ {
        if selectable { Text(body_).textSelection(.enabled) } else { Text(body_) }
      }
    } actions: {
      actions
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

extension EmptyState where Actions == EmptyView {
  public init(icon: String, title: String, body: String? = nil, selectable: Bool = false) {
    self.init(icon: icon, title: title, body: body, selectable: selectable) { EmptyView() }
  }
}

extension View {
  /// Centres `placeholder` over this list or scroll view while `isEmpty`, rather
  /// than top-aligned in a row of it.
  public func emptyState<Placeholder: View>(
    when isEmpty: Bool, grouped: Bool = true, @ViewBuilder _ placeholder: () -> Placeholder
  ) -> some View {
    let placeholder = placeholder()
    return
      overlay {
        if isEmpty { placeholder }
      }
      #if os(iOS)
        // A grouped list with no rows draws plain white; keep its grey so the
        // screen doesn't flash when the first row arrives.
        .scrollContentBackground(isEmpty && grouped ? .hidden : .automatic)
        .background {
          if isEmpty && grouped { Color(uiColor: .systemGroupedBackground).ignoresSafeArea() }
        }
      #endif
  }
}

public struct Loading: View {
  @Environment(\.theme) private var theme
  let label: String

  public init(label: String) {
    self.label = label
  }

  public var body: some View {
    VStack(spacing: 10) {
      ProgressView()
        .tint(theme.textMuted)
      Text(label)
        .font(.scaled(.subheadline))
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 28)
    .accessibilityElement(children: .combine)
    .accessibilityLabel(label)
  }
}

// MARK: - Wrapping rows

/// Lay controls out left to right, wrapping to a new row when the next one
/// would not fit. Items in a row share its width equally, so a row of two
/// reads as two columns rather than two differently-sized buttons.
///
/// An `HStack` of buttons does the opposite: it squeezes every label until the
/// text wraps mid-word, which is how "Mark as done" became three lines on a
/// phone.
///
/// `packed` is for badges and chips: each keeps its own width from the leading
/// edge, rather than being spread into columns across a wide card.
public struct FlowRow: SwiftUI.Layout {
  public var spacing: CGFloat = 8
  public var rowSpacing: CGFloat = 8
  public var packed = false

  public init(spacing: CGFloat = 8, rowSpacing: CGFloat = 8, packed: Bool = false) {
    self.spacing = spacing
    self.rowSpacing = rowSpacing
    self.packed = packed
  }

  public func sizeThatFits(proposal: ProposedViewSize, subviews: LayoutSubviews, cache: inout ()) -> CGSize {
    let width = proposal.replacingUnspecifiedDimensions().width
    let rows = rows(subviews, in: width)
    let height = rows.reduce(0) { $0 + rowHeight($1, subviews: subviews) }
      + rowSpacing * CGFloat(max(0, rows.count - 1))

    return CGSize(width: width, height: height)
  }

  public func placeSubviews(
    in bounds: CGRect, proposal: ProposedViewSize, subviews: LayoutSubviews, cache: inout ()
  ) {
    var y = bounds.minY
    for row in rows(subviews, in: bounds.width) {
      let height = rowHeight(row, subviews: subviews)
      let cells = cellWidths(row, subviews: subviews, in: bounds.width)
      var x = bounds.minX
      for (index, cell) in zip(row, cells) {
        // Centred in the cell: a control that declines to fill it — a ghost
        // button, say — should still sit on the column, not against its edge.
        subviews[index].place(
          at: CGPoint(x: x + cell / 2, y: y + height / 2), anchor: .center,
          proposal: ProposedViewSize(width: cell, height: height))
        x += cell + spacing
      }
      y += height + rowSpacing
    }
  }

  private func cellWidths(_ row: [Int], subviews: LayoutSubviews, in width: CGFloat) -> [CGFloat] {
    Self.cellWidths(
      ideals: row.map { subviews[$0].sizeThatFits(.unspecified).width }, in: width,
      spacing: spacing, packed: packed)
  }

  /// Equal columns, unless one would truncate a wider label the row has room
  /// for — then each gets its ideal width plus an equal share of the rest.
  /// Packed, each just gets its ideal width.
  static func cellWidths(ideals: [CGFloat], in width: CGFloat, spacing: CGFloat, packed: Bool) -> [CGFloat] {
    let available = width - spacing * CGFloat(ideals.count - 1)
    if packed { return ideals.map { min($0, available) } }
    let equal = available / CGFloat(ideals.count)
    guard ideals.contains(where: { $0 > equal }) else { return ideals.map { _ in equal } }
    let spare = max(0, available - ideals.reduce(0, +)) / CGFloat(ideals.count)
    return ideals.map { min($0 + spare, available) }
  }

  /// Greedy packing on each subview's ideal width — the width it wants before
  /// anything gets compressed.
  private func rows(_ subviews: LayoutSubviews, in width: CGFloat) -> [[Int]] {
    var rows: [[Int]] = []
    var current: [Int] = []
    var used: CGFloat = 0
    for index in subviews.indices {
      let ideal = subviews[index].sizeThatFits(.unspecified).width
      let needed = current.isEmpty ? ideal : used + spacing + ideal
      if !current.isEmpty, needed > width {
        rows.append(current)
        current = [index]
        used = ideal
      } else {
        current.append(index)
        used = needed
      }
    }
    if !current.isEmpty { rows.append(current) }

    return rows
  }

  private func rowHeight(_ row: [Int], subviews: LayoutSubviews) -> CGFloat {
    row.reduce(0) { max($0, subviews[$1].sizeThatFits(.unspecified).height) }
  }
}
