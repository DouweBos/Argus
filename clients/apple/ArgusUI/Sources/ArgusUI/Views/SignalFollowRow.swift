import ArgusCore
import SwiftUI

/// One followed item: its source, title, what it's for and when it ends; a
/// derived item indented under the one it came from, an ended one dimmed.
/// Shared by the Mac's and the phone's Following sections.
public struct SignalFollowRowLabel: View {
  @Environment(\.theme) private var theme
  let row: SignalFollowRow

  public init(row: SignalFollowRow) {
    self.row = row
  }

  #if os(iOS)
    private let titleSize: CGFloat = 15
    private let detailSize: CGFloat = 13
  #else
    private let titleSize: CGFloat = 13
    private let detailSize: CGFloat = 11.5
  #endif

  public var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Image(systemName: SignalEventPicker.sourceSymbol(SignalFollowList.source(of: row.follow.kind)))
        .font(.scaled(size: detailSize + 1))
        .foregroundStyle(theme.textSecondary)
        .frame(width: TextScale.shared(18))
        .accessibilityLabel(SignalFollowList.source(of: row.follow.kind))
      VStack(alignment: .leading, spacing: 2) {
        Text(row.follow.title)
          .font(.scaled(size: titleSize, weight: .medium))
          .foregroundStyle(theme.text)
          .lineLimit(2)
          .truncationMode(.tail)
        Text(row.subtitle)
          .font(.scaled(size: detailSize))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(3)
        if let unreachable = row.follow.unreachable {
          Label(unreachable, systemImage: Icon.warning)
            .font(.scaled(size: detailSize))
            .foregroundStyle(theme.warning)
            .lineLimit(2)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .padding(.leading, row.derived ? TextScale.shared(28) : 0)
    .opacity(row.ended ? 0.55 : 1)
    .accessibilityElement(children: .combine)
  }
}

/// A followed row's menu: Open, Extend (1 week, 2 weeks, 1 month, No end), Catch up
/// and Stop following. Extend leads when the follow ends today or tomorrow; Catch up
/// shows when `catchUp` is set.
public struct SignalFollowMenuItems: View {
  let row: SignalFollowRow
  let open: () -> Void
  let extend: (Double?) -> Void
  let catchUp: (() -> Void)?
  let stop: () -> Void

  public init(
    row: SignalFollowRow, open: @escaping () -> Void, extend: @escaping (Double?) -> Void,
    catchUp: (() -> Void)? = nil, stop: @escaping () -> Void
  ) {
    self.row = row
    self.open = open
    self.extend = extend
    self.catchUp = catchUp
    self.stop = stop
  }

  public var body: some View {
    if row.endingSoon { extendMenu }
    Button("Open", systemImage: Icon.openExternal, action: open)
    if !row.endingSoon { extendMenu }
    if let catchUp { Button("Catch up", systemImage: Icon.history, action: catchUp) }
    Divider()
    Button("Stop following", systemImage: Icon.close, role: .destructive, action: stop)
  }

  private var extendMenu: some View {
    Menu {
      ForEach(SignalFollowList.extensions(row.follow)) { option in
        Button(option.label) { extend(option.endsAt) }
      }
    } label: {
      Label("Extend", systemImage: Icon.clock)
    }
  }
}

/// The ellipsis button a followed row's menu hangs from.
public struct SignalFollowMenu: View {
  let row: SignalFollowRow
  let open: () -> Void
  let extend: (Double?) -> Void
  let catchUp: (() -> Void)?
  let stop: () -> Void

  public init(
    row: SignalFollowRow, open: @escaping () -> Void, extend: @escaping (Double?) -> Void,
    catchUp: (() -> Void)? = nil, stop: @escaping () -> Void
  ) {
    self.row = row
    self.open = open
    self.extend = extend
    self.catchUp = catchUp
    self.stop = stop
  }

  public var body: some View {
    Menu {
      SignalFollowMenuItems(row: row, open: open, extend: extend, catchUp: catchUp, stop: stop)
    } label: {
      Image(systemName: "ellipsis.circle")
        .font(.scaled(size: 15))
        .frame(minWidth: 28, minHeight: 28)
        .contentShape(.rect)
    }
    #if os(macOS)
      .menuStyle(.borderlessButton)
      .menuIndicator(.hidden)
      .fixedSize()
    #endif
    .clickable()
    .accessibilityLabel("Actions for \(row.follow.title)")
  }
}
