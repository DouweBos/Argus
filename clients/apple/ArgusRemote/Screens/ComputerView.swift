import ArgusUI
import SwiftUI

/// One paired computer: what it granted this phone, and how to leave it.
struct ComputerView: View {
  @Environment(\.theme) private var theme
  @Environment(AppStore.self) private var app
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(\.dismiss) private var dismiss

  let deviceId: String
  @State private var name = ""
  @State private var saved = false
  @State private var confirmingUnpair = false
  @State private var removing: AccountMember?

  private var computer: DeviceIdentity? {
    app.hosts.first { $0.deviceId == deviceId }
  }

  var body: some View {
    SettingsPage {
      if let computer {
        content(computer)
      } else {
        SettingsGroup {
          Text("This computer is no longer paired.")
            .font(.scaled(size: 13))
            .foregroundStyle(theme.textSecondary)
          Btn(label: "Back", tone: .secondary, small: true, hugs: true) { router.popToRoot() }
        }
      }
    }
    .navigationTitle(computer?.label ?? "Computer")
    .navigationBarTitleDisplayMode(.inline)
    .task { name = computer?.label ?? "" }
    .task(id: host.connection == .ready) {
      if computer?.deviceId == app.activeHostId, host.connection == .ready {
        await host.loadIntegrations()
        await host.loadSlackStatus()
      }
    }
    // Presence moves while the list is open: a host going quiet or coming back.
    .liveRefresh(enabled: computer?.isAccountHost == true, every: AccountStore.presencePollInterval) {
      await app.account.refreshDirectory()
    }
    .alert(
      "Remove “\(AccountMemberText.title(removing, fallback: ""))” from your account?",
      isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
      presenting: removing
    ) { member in
      Button("Cancel", role: .cancel) {}
      Button("Remove", role: .destructive) {
        Task {
          await app.account.remove(memberId: member.id)
          router.popToRoot()
        }
      }
    } message: { _ in
      Text("Your devices stop connecting to it through the account. Link it again with a new code.")
    }
    .alert("Unpair “\(computer?.label ?? "")”?", isPresented: $confirmingUnpair) {
      Button("Cancel", role: .cancel) {}
      Button("Unpair", role: .destructive) {
        Task {
          await app.unpairHost(deviceId)
          router.popToRoot()
        }
      }
    } message: {
      Text(
        "This phone loses access until you pair with that computer again. Revoke it in Argus too if the phone was lost."
      )
    }
  }

  @ViewBuilder
  private func content(_ computer: DeviceIdentity) -> some View {
    let active = computer.deviceId == app.activeHostId

    SettingsGroup("Connection") {
      SettingsRow(active ? host.connection.label : "Not connected", description: GrantLabel.text(computer.capabilities)) {
        if active {
          StatusDot(tone: host.connection == .ready ? .success : .warning, pulse: false)
        } else {
          Btn(label: "Connect", small: true, hugs: true) {
            Task {
              await app.selectHost(computer.deviceId)
              router.popToRoot()
            }
          }
        }
      }
      if let presence = app.presence(of: computer) {
        SettingsRow(
          "Argus Account",
          description: "On your Argus account, so it connects without a QR code. "
            + AccountPresenceText.text(online: presence.online, lastSeen: presence.lastSeen, unfinished: presence.unfinished)
        )
      }
    }

    if active, !host.integrations.isEmpty || host.slackOverview != nil {
      SettingsGroup(
        "Integrations",
        footer: "Keys and tokens typed here go to the computer's secret store and never come back to this phone."
      ) {
        ForEach(IntegrationKind.allCases.filter(available), id: \.self) { kind in
          NavigationLink(value: Route.integration(kind)) {
            SettingsLinkRow(kind.name, value: integrationState(kind)) { SettingsRowIcon(IntegrationIcon.symbol(kind)) }
          }
          .buttonStyle(.settingsRow)
          .settingsRowFlush()
        }
      }
    }

    if !computer.isAccountHost {
      SettingsGroup("Name", footer: "Only shown on this phone.") {
        SettingsRow("Name", stacked: true) {
          HStack(spacing: 8) {
            ThemedTextField(placeholder: "Computer name", text: $name, input: .name) { save(computer) }
            Btn(label: saved ? "Saved" : "Save", tone: .secondary, small: true, hugs: true) { save(computer) }
              .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || name == computer.label)
          }
        }
      }
    }

    if app.account.isSignedIn, computer.accountHostId == nil {
      SettingsGroup(
        "Your account",
        footer: "Add it to your Argus account so your other devices reach it without a QR code, and from anywhere through its own tunnel. Confirm the code on the computer too."
      ) {
        SettingsRow("Add to your account") {
          Btn(label: "Add", tone: .secondary, small: true, hugs: true) {
            router.push(.addComputer)
            Task { await app.addConnectedHostToAccount() }
          }
          .disabled(!active || host.connection != .ready || !computer.hasControl)
        }
      }
    }

    SettingsGroup(
      "Addresses",
      footer:
        "Every route this computer advertised: Wi-Fi, Tailscale when both devices are on your tailnet, and the tunnel it gets from your Argus account. The simplest one that answers wins, and a better one is picked up when your network changes."
    ) {
      ForEach(computer.candidateEndpoints, id: \.url) { endpoint in
        HStack(spacing: 8) {
          Text(DeviceIdentity.gatewayHost(endpoint.url))
            .font(.scaled(size: 14, design: .monospaced))
            .foregroundStyle(theme.text)
            .lineLimit(1)
            .truncationMode(.middle)
          Spacer(minLength: 6)
          if endpoint.url == computer.url, active, host.connection == .ready {
            Badge(label: "In use", tone: .success)
          }
          Badge(label: endpoint.kind.label)
        }
      }
    }

    SettingsGroup("Gateway") {
      // Account computers carry a synthetic `account:<id>` device id; show the host's own id.
      if computer.isAccountHost, let hostId = computer.accountHostId {
        SettingsRow("Computer", description: "\(hostId.prefix(8)) on your Argus account")
      } else {
        SettingsRow("Device", description: String(computer.deviceId.prefix(8)))
      }
      if let pairedAt = computer.pairedAt {
        SettingsRow(
          "Paired",
          description: Date(timeIntervalSince1970: pairedAt / 1000).formatted(date: .abbreviated, time: .omitted))
      }
    }

    if computer.isAccountHost {
      SettingsGroup(footer: "Every device on your account stops connecting to it. Link it again with a new code.") {
        HStack {
          Spacer()
          Btn(label: "Remove from Account", tone: .danger, small: true, hugs: true) {
            removing = computer.accountHostId.flatMap { app.account.host($0)?.member }
          }
        }
      }
    } else {
      SettingsGroup(
        footer:
          "Removes this computer's key from the phone. Nothing on the computer changes — revoke the device there to cut it off for good."
      ) {
        HStack {
          Spacer()
          Btn(label: "Unpair", tone: .danger, small: true, hugs: true) { confirmingUnpair = true }
        }
      }
    }
  }

  private func available(_ kind: IntegrationKind) -> Bool {
    if let id = kind.keyIntegration { return host.integrations.contains { $0.id == id } }
    return host.slackOverview != nil
  }

  private func integrationState(_ kind: IntegrationKind) -> String {
    if let id = kind.keyIntegration {
      guard let status = host.integrations.first(where: { $0.id == id }) else { return "" }
      return IntegrationLabels.account(status) ?? IntegrationLabels.state(status)
    }
    let connected = host.slackWorkspaces.filter(\.configured)
    guard let first = connected.first else { return "Not connected" }
    if connected.count > 1 { return "\(connected.count) workspaces" }
    return first.workspace ?? SlackLabels.state(first.state)
  }

  private func save(_ computer: DeviceIdentity) {
    Task {
      await app.renameHost(computer.deviceId, to: name)
      saved = true
      try? await Task.sleep(for: .milliseconds(1200))
      saved = false
    }
  }
}
