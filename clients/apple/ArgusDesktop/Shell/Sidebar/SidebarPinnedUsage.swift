import ArgusCore
import ArgusUI
import SwiftUI

/// The Usage button's session-limits card, pinned above the sidebar's foot
/// with a pace tick on each meter. Clicking it opens Usage.
struct SidebarPinnedUsage: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(\.theme) private var theme
  @State private var hovered = false

  var body: some View {
    Button {
      if model.route != .usage(.limits) { MacTelemetry.capture(.sidebarUsageUsed(action: .open)) }
      model.navigate(.usage(.limits))
    } label: {
      VStack(alignment: .leading, spacing: 8) {
        Text("Current session")
          .font(.scaled(size: 11, weight: .semibold))
          .foregroundStyle(theme.textMuted)
        UsageSessionLimits(limits: store.usageLimits, error: store.usageLimitsError, showsPace: true)
      }
      .padding(10)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(hovered ? theme.bgHover : .clear, in: RoundedRectangle(cornerRadius: 8))
      .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .onHover { hovered = $0 }
    .help("Open Usage")
    .contextMenu {
      Button("Unpin from Sidebar") { SidebarPinnedUsage.setPinned(false) }
    }
    .padding(.horizontal, 8)
    .padding(.top, 4)
    // The host pushes each account's fresh numbers once loaded; the poll catches a reconnect.
    .liveRefresh(enabled: store.connection == .ready, every: .seconds(60)) {
      await store.loadUsageLimits()
    }
  }

  /// Pins or unpins the card from the sidebar itself, counted once per change.
  @MainActor static func setPinned(_ pinned: Bool) {
    let prefs = AppPreferences.shared
    guard prefs.pinUsageInSidebar != pinned else { return }
    prefs.pinUsageInSidebar = pinned
    MacTelemetry.capture(.sidebarUsageUsed(action: pinned ? .pin : .unpin))
  }
}
