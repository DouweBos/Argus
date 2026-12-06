import ArgusCore
import ArgusUI
import SwiftUI

/// The machines this window drives, as an icon in the sidebar's top bar:
/// narrows the sidebar to one and shows it on the screens that aren't about a session.
struct MachinesMenu: View {
  @Environment(DesktopModel.self) private var model
  @Environment(RemoteHostsStore.self) private var hosts
  @Environment(AccountStore.self) private var account
  @Environment(\.openSettings) private var openSettings

  var body: some View {
    SidebarMenuButton(
      model.machineFilter.map(hosts.label) ?? "All Machines", systemImage: "desktopcomputer",
      selected: model.machineFilter != nil
    ) {
      ChromeMenuItem("All Machines", icon: .symbol("square.grid.2x2"), checked: model.machineFilter == nil) {
        model.showMachine(nil)
      }
      ChromeMenuEntry.divider
      for id in hosts.machines {
        ChromeMenuItem(
          hosts.label(id), subtitle: subtitle(id),
          icon: .symbol(id == Hosts.local ? "laptopcomputer" : Icon.desktop), checked: model.machineFilter == id
        ) { model.showMachine(id) }
      }
      ChromeMenuEntry.divider
      ChromeMenuEntry.header("Open in New Tab")
      for id in hosts.machines {
        ChromeMenuItem(hosts.label(id), icon: .symbol("plus.rectangle.on.rectangle")) { model.openHostTab(id) }
      }
      ChromeMenuEntry.divider
      ChromeMenuItem("Hosts Settings", icon: .symbol(Icon.gear)) {
        model.settingsTab = .hosts
        openSettings()
      }
    }
    .overlay(alignment: .topTrailing) {
      if let id = model.machineFilter { StatusDot(tone: hosts.state(id).tone).scaleEffect(0.8).allowsHitTesting(false) }
    }
    .help(model.machineFilter.map { "Showing \(hosts.label($0)) only" } ?? "All machines")
    .accessibilityLabel("Machines")
    // Account computers' online state, kept current while the window is up.
    .liveRefresh(enabled: account.isSignedIn, every: AccountStore.presencePollInterval) {
      await account.refreshDirectory()
    }
  }

  /// The link's state; for an account computer that isn't attached, whether it's online.
  private func subtitle(_ id: HostId) -> String {
    let state = hosts.state(id)
    guard state != .ready, let accountHost = hosts.identity(id)?.accountHostId.flatMap(account.host) else {
      return state.title
    }
    return "\(state.title) · \(AccountPresenceText.text(online: accountHost.online, lastSeen: accountHost.lastSeen, unfinished: accountHost.unfinished))"
  }
}

/// A project's machine, beside its name, with how its link is doing.
struct HostBadge: View {
  @Environment(RemoteHostsStore.self) private var hosts
  @Environment(\.theme) private var theme
  let hostId: HostId

  var body: some View {
    HStack(spacing: 4) {
      StatusDot(tone: hosts.state(hostId).tone)
      Text(hosts.label(hostId)).lineLimit(1)
      if hostId != Hosts.local, hosts.state(hostId) != .ready {
        Text(hosts.state(hostId) == .detached ? "detached" : "offline")
      }
    }
    .font(.scaled(.caption))
    .foregroundStyle(theme.textSecondary)
    .help(hosts.state(hostId).title)
  }
}

/// The screen is about a machine that isn't answering: what's shown is its
/// last snapshot, and its agents keep running there.
struct HostOfflineBanner: View {
  @Environment(DesktopModel.self) private var model
  @Environment(RemoteHostsStore.self) private var hosts
  @Environment(\.theme) private var theme

  private var hostId: HostId? {
    let id = model.route.sessionId.map(model.host(ofSession:)) ?? hosts.focused
    return id == Hosts.local || hosts.state(id) == .ready ? nil : id
  }

  var body: some View {
    if let hostId {
      HStack(spacing: 8) {
        Image(systemName: "bolt.horizontal.circle")
        Text(message(hostId))
        Spacer()
      }
      .font(.scaled(.callout))
      .padding(.horizontal, 12)
      .padding(.vertical, 6)
      .background(theme.warningSoft)
    }
  }

  private func message(_ id: HostId) -> String {
    let name = hosts.label(id)
    return hosts.state(id) == .detached
      ? "\(name) is detached. This is its last snapshot; attach it in Settings → Hosts to work on it."
      : "\(name) isn't connected. Its agents keep running there; this is its last snapshot until it reconnects."
  }
}
