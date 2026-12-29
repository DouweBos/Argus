import ArgusCore
import ArgusKit
import SwiftUI

/// What a widget row's menu asks for; the screen does it.
public enum CustomWidgetAction: Sendable {
  case edit, fix, refresh, delete
}

/// One of the computer's widgets: a live thumbnail, its title, where its data
/// comes from and when it last refreshed, and a menu of what can be done to it.
public struct CustomWidgetRow: View {
  @Environment(\.theme) private var theme
  let widget: ArgusProtocol.CustomWidget
  let refreshing: Bool
  /// The menu acts on the computer, so a device that may only look gets none.
  let canControl: Bool
  let act: (CustomWidgetAction) -> Void
  @State private var confirmingDelete = false

  public init(
    widget: ArgusProtocol.CustomWidget, refreshing: Bool = false, canControl: Bool,
    act: @escaping (CustomWidgetAction) -> Void
  ) {
    self.widget = widget
    self.refreshing = refreshing
    self.canControl = canControl
    self.act = act
  }

  /// Every row's thumbnail takes the same slot, so titles line up whatever the size.
  private static let thumbnail = CGSize(width: 72, height: 52)

  public var body: some View {
    let caption = CustomWidgetText.caption(widget, refreshing: refreshing)
    let size = widget.sizes.preview
    HStack(spacing: 12) {
      let points = CustomWidgetCard.points(size)
      CustomWidgetCard(widget, size: size, scale: min(Self.thumbnail.height / points.height, Self.thumbnail.width / points.width))
        .frame(width: Self.thumbnail.width, height: Self.thumbnail.height)
      VStack(alignment: .leading, spacing: 3) {
        Text(widget.title)
          .font(.scaled(size: 14, weight: .semibold))
          .foregroundStyle(theme.text)
          .lineLimit(1)
        (Text(widget.sourceLabel).foregroundStyle(theme.textSecondary)
          + Text(" · ").foregroundStyle(theme.textMuted)
          + Text(caption.text).foregroundStyle(caption.warning ? theme.warning : theme.textSecondary))
          .font(.scaled(size: 12))
          .lineLimit(1)
      }
      Spacer(minLength: 8)
      if canControl { menu }
    }
    .padding(.vertical, 2)
    .confirmationDialog("Delete \(widget.title)?", isPresented: $confirmingDelete, titleVisibility: .visible) {
      Button("Delete Widget", role: .destructive) { act(.delete) }
    } message: {
      Text("It stops refreshing and disappears from every Home Screen it's on.")
    }
  }

  private var menu: some View {
    Menu {
      if widget.status == .failed {
        Button { act(.fix) } label: { Label("Ask to Fix", systemImage: Icon.assistant) }
      }
      Button { act(.edit) } label: { Label("Edit", systemImage: Icon.pencil) }
      Button { act(.refresh) } label: { Label("Refresh Now", systemImage: Icon.refresh) }
        .disabled(refreshing || widget.status == .needsApproval)
      Divider()
      Button(role: .destructive) { confirmingDelete = true } label: { Label("Delete", systemImage: Icon.trash) }
    } label: {
      Image(systemName: Icon.ellipsis)
        .font(.scaled(size: 14, weight: .semibold))
        .foregroundStyle(theme.textSecondary)
        .frame(width: 30, height: 30)
        .contentShape(Rectangle())
    }
    .menuStyle(.button)
    .buttonStyle(.argusPlain)
    .menuIndicator(.hidden)
    .fixedSize()
    .clickable()
    .accessibilityLabel("Actions for \(widget.title)")
  }
}

/// Your widgets, empty: where to start.
public struct CustomWidgetsEmptyRow: View {
  @Environment(\.theme) private var theme

  public init() {}

  public var body: some View {
    HStack(spacing: 12) {
      Image(systemName: Icon.widgets)
        .font(.scaled(size: 18))
        .foregroundStyle(theme.textMuted)
        .frame(width: 52, height: 52)
        .background(theme.bgTertiary, in: .rect(cornerRadius: 12))
      Text("Pick a template or describe one")
        .font(.scaled(size: 13))
        .foregroundStyle(theme.textSecondary)
    }
  }
}
