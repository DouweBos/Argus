import ArgusCore
import ArgusUI
import SwiftUI

/// Settings → Remote: the gateway, routes, addresses, push, pairing and the
/// paired devices — the desktop's Remote access section.
struct RemoteSettingsTab: View {
  @Environment(HostStore.self) private var store
  @State private var model: RemoteSettingsModel?

  var body: some View {
    Group {
      if let model {
        RemoteSettingsForm(model: model)
      } else {
        ProgressView()
      }
    }
    .task {
      if model == nil { model = RemoteSettingsModel(store: store) }
      await model?.appear()
    }
    .onDisappear { model?.disappear() }
  }
}

private struct RemoteSettingsForm: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var store
  @Bindable var model: RemoteSettingsModel
  @AppStorage(HuddleDisplayName.key) private var huddleName = ""
  /// Set once the user has confirmed what turning remote access on exposes.
  @AppStorage("remoteAccessConsented") private var consented = false
  @State private var confirmingEnable = false

  private var status: ArgusProtocol.RemoteStatus? { model.status }
  private var enabled: Bool { status?.enabled ?? false }

  var body: some View {
    SettingsPage {
      SettingsGroup(
        "Remote access",
        footer: "Pair a phone to monitor your projects and agents from anywhere. Argus runs an end-to-end-encrypted gateway that devices reach on this network or your tailnet, and from anywhere through this Mac's managed tunnel once it's on your Argus account — no inbound ports. Paired devices monitor and approve prompts by default; grant a device control to also let it drive agents. Creating projects always stays on this machine."
      ) {
        SettingsRow("Enable remote access") {
          HStack(spacing: 10) {
            if let status {
              ToneLabel(
                tone: enabled ? RemoteAccessLabels.reachabilityTone(status) : .idle,
                text: enabled ? RemoteAccessLabels.reachabilityLabel(status) : "off")
            }
            Toggle("Enable remote access", isOn: enableBinding)
              .toggleStyle(.argusSwitch)
              .controlSize(.small)
              .disabled(model.busy || status == nil)
              .confirmationDialog("Turn on remote access?", isPresented: $confirmingEnable, titleVisibility: .visible) {
                Button("Turn On") {
                  consented = true
                  MacTelemetry.capture(.remoteAccessConsent(confirmed: true))
                  setEnabled(true)
                }
                Button("Cancel", role: .cancel) {
                  MacTelemetry.capture(.remoteAccessConsent(confirmed: false))
                }
              } message: {
                Text(
                  "Phones and browsers you pair will be able to reach this Mac on your network, over Tailscale and, once it's on your Argus account, from anywhere through its tunnel. Every connection is end-to-end encrypted and only paired devices get in. Remote access stays on across restarts until you turn it off."
                )
              }
              .task(id: enabled) { if enabled { consented = true } }
          }
        }
        if store.hostFeatures.keepAwake {
          SettingsToggleRow(
            "Keep this Mac awake",
            description: "While it's plugged in, this Mac stays awake with the lid closed so your devices can reach it and agents keep running. On battery it sleeps as usual.",
            isOn: Binding(
              get: { status?.keepAwake ?? true },
              set: { next in
                Task { _ = await model.apply(.init(keepAwake: next), setting: .keepAwake, on: next) }
              })
          )
          .disabled(model.busy || !enabled)
        }
      }

      RemoteTunnelSections(model: model)

      SettingsGroup(
        "Addresses",
        footer: "Synced to every paired device on connect, in the order they're tried."
      ) {
        let endpoints = status.map(RemoteAccessLabels.orderedEndpoints) ?? []
        if endpoints.isEmpty {
          SettingsRow("Addresses") {
            Text(enabled ? "resolving" : "—").foregroundStyle(theme.textSecondary)
          }
        } else {
          ForEach(Array(endpoints.enumerated()), id: \.offset) { index, endpoint in
            SettingsRow("\(index + 1). \(RemoteAccessLabels.endpoint(endpoint.kind))") {
              Text(endpoint.url).font(.system(.body, design: .monospaced)).textSelection(.enabled)
            }
          }
        }
      }

      SettingsGroup(
        "Web client on this network",
        footer: "Lets a browser on your Wi-Fi open Argus at this Mac's local address and pair like any other device. The page travels unencrypted, so anyone on the same network could tamper with it: only turn this on for networks you trust. Over the tunnel or your tailnet the web client is always available."
      ) {
        SettingsToggleRow(
          "Serve the web client on this network",
          isOn: Binding(
            get: { status?.lanWebClient ?? false },
            set: { next in
              Task { _ = await model.apply(.init(lanWebClient: next), setting: .lanWebClient, on: next) }
            })
        )
        .disabled(model.busy || !enabled)
        if enabled, let status, status.lanWebClient == true {
          SettingsRow("Address") {
            Text(RemoteAccessLabels.webClientUrl(status.lanUrl)).textSelection(.enabled)
          }
        }
      }

      RemoteMcpSection(
        status: status, busy: model.busy,
        setEnabled: { next in
          Task { _ = await model.apply(.init(mcpClients: next), setting: .mcpClients, on: next) }
        },
        decide: { request, access in Task { await model.decideMcp(request, access: access) } },
        setAccess: { grant, access in Task { await model.setMcpAccess(grant, access: access) } },
        revoke: { model.revokingMcp = $0 })

      RemotePushSection(model: model, gatewayOn: enabled)

      SettingsGroup("Notifications") {
        SettingsToggleRow(
          "Notify my devices while I'm using Argus",
          description: "Off by default: your phone and browsers stay quiet whenever the Argus window is focused, so they only interrupt you when you've stepped away.",
          isOn: toggle(\.notifyWhenFocused, .notifyWhenFocused) { .init(notifyWhenFocused: $0) }
        )
        .disabled(model.busy || !enabled)
      }

      SettingsGroup(
        "Devices", footer: "Scan the QR on your phone, then confirm the 6-digit code matches on both screens."
      ) {
        SettingsRow("Pair a device") {
          Button(model.canPair ? "Start Pairing" : "Waiting for an address") {
            Task { await model.startPairing() }
          }
          .disabled(!model.canPair)
        }
        ForEach(status?.devices ?? [], id: \.deviceId) { device in
          RemoteDeviceRow(
            model: model, device: device,
            connected: status?.connectedDeviceIds.contains(device.deviceId) ?? false)
        }
      }

      SettingsGroup("Huddles") {
        SettingsRow(
          "Your name on a huddle invite", description: "Used in “… wants you to join”. Empty uses the name you commit under."
        ) {
          TextField("Your name on a huddle invite", text: $huddleName, prompt: Text("Your name"))
            .textFieldStyle(.roundedBorder)
            .frame(width: 200)
        }
      }

      if let error = model.error {
        Text(error).foregroundStyle(theme.error).textSelection(.enabled)
      }
    }
    .argusSheet(isPresented: Binding(get: { model.pairing.presented }, set: { model.pairing.presented = $0 })) {
      PairingPanel(model: model.pairing)
    }
    .alert(
      "Revoke “\(model.revoking?.label ?? "")”?",
      isPresented: Binding(get: { model.revoking != nil }, set: { if !$0 { model.revoking = nil } }),
      presenting: model.revoking
    ) { device in
      Button("Revoke", role: .destructive) {
        Task { await model.revoke(deviceId: device.deviceId) }
      }
      Button("Cancel", role: .cancel) {}
    } message: { _ in
      Text("Its pinned key is deleted and any live connection drops immediately. It has to pair again to come back.")
    }
    .alert(
      "Revoke “\(model.revokingMcp?.clientName ?? "")”?",
      isPresented: Binding(get: { model.revokingMcp != nil }, set: { if !$0 { model.revokingMcp = nil } }),
      presenting: model.revokingMcp
    ) { grant in
      Button("Revoke", role: .destructive) {
        Task { await model.revokeMcp(grant) }
      }
      Button("Cancel", role: .cancel) {}
    } message: { _ in
      Text("Its tokens stop working and any live connection drops immediately. It has to sign in again to come back.")
    }
  }

  /// A toggle bound to a status flag that writes through `remote_set_config`.
  /// Turning remote access on asks once; turning it off never does.
  private var enableBinding: Binding<Bool> {
    Binding(
      get: { enabled },
      set: { next in
        if next && !consented {
          confirmingEnable = true
        } else {
          setEnabled(next)
        }
      })
  }

  private func setEnabled(_ on: Bool) {
    Task { _ = await model.apply(.init(enabled: on), setting: .enabled, on: on) }
  }

  private func toggle(
    _ key: KeyPath<ArgusProtocol.RemoteStatus, Bool>, _ setting: MacTelemetryEvent.RemoteSetting,
    _ patch: @escaping (Bool) -> ArgusProtocol.RemoteConfigPatch
  ) -> Binding<Bool> {
    Binding(
      get: { model.status?[keyPath: key] ?? false },
      set: { next in Task { _ = await model.apply(patch(next), setting: setting, on: next) } })
  }
}

/// A status dot with its words, as Peacock's `StatusDot` label.
struct ToneLabel: View {
  @Environment(\.theme) private var theme
  let tone: RemoteTone
  let text: String

  var body: some View {
    HStack(spacing: 6) {
      StatusDot(tone: tone.dotTone)
      Text(text).foregroundStyle(theme.textSecondary).lineLimit(1).truncationMode(.middle)
    }
  }
}

extension RemoteTone {
  var dotTone: Tone {
    switch self {
    case .success: .success
    case .idle: .muted
    case .error: .danger
    }
  }
}
