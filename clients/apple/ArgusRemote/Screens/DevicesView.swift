import ArgusUI
import SwiftUI

/// Simulators and emulators on the computer: running ones open, shut-down
/// ones boot. Polled — there is no push channel for the set.
struct DevicesView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(\.stackPush) private var stackPush

  /// The open Pair Android Phone sheet's flow.
  @State private var pairing: AndroidPairingModel?
  /// Boot keys of the devices this screen is booting.
  @State private var booting: Set<String> = []
  @State private var actionError: String?

  var body: some View {
    List {
      if let actionError {
        Banner(text: actionError, tone: .danger, onDismiss: { self.actionError = nil }, wraps: true)
          .listRowBackground(Color.clear)
      }
      ForEach(groups, id: \.host) { group in
        Section {
          ForEach(group.devices) { device in
            Group {
              if device.booted {
                StackLink(route: route(device)) {
                  DeviceListRow(device: device, booting: false)
                }
              } else {
                DeviceListRow(device: device, booting: isBooting(device)) {
                  // EAS devices start and end through their device host.
                  if host.hasControl, !device.isEas {
                    Btn(
                      label: isBooting(device) ? "Booting" : "Boot", tone: .secondary, small: true,
                      hugs: true, busy: isBooting(device)
                    ) { boot(device) }
                    .disabled(isBooting(device))
                  }
                }
              }
            }
            .swipeActions {
              if device.wireless == true, host.hasControl {
                Button("Disconnect", systemImage: "wifi.slash", role: .destructive) { disconnect(device) }
              }
            }
          }
        } header: {
          if group.host == groups.first?.host {
            VStack(alignment: .leading, spacing: 10) {
              Text(summary)
                .font(.scaled(size: 13))
                .foregroundStyle(theme.textMuted)
                .textCase(nil)
              // One section on the computer alone would only repeat the title.
              if groups.count > 1 { Text(group.host ?? "This computer") }
            }
          } else {
            Text(group.host ?? "This computer")
          }
        }
      }
    }
    .loadPhase(
      LoadPhase(loaded: host.devicesLoaded, error: nil, isEmpty: devices.isEmpty),
      loading: "Looking for devices"
    ) {
      EmptyState(
        icon: Icon.devices,
        title: "No devices",
        body: host.hostFeatures.iosSimulators
          ? "Simulators and emulators on your computer show up here."
          : "Emulators on your computer show up here.")
    }
    .navigationTitle("Devices")
    .toolbar {
      if host.hasControl {
        ToolbarItem(placement: .primaryAction) {
          Button("Pair Android Phone", systemImage: Icon.pairPhone) {
            pairing = AndroidPairingModel(host: host)
          }
        }
      }
    }
    .sheet(isPresented: pairingPresented) {
      if let pairing {
        AndroidPairingSheet(model: pairing) { _ in Task { await host.refreshDevices() } }
      }
    }
    .refreshable { await host.refreshDevices() }
    .liveRefresh(enabled: host.connection == .ready) { await host.refreshDevices() }
  }

  private var pairingPresented: Binding<Bool> {
    Binding(get: { pairing != nil }, set: { if !$0 { pairing = nil } })
  }

  private func disconnect(_ device: RemoteDevice) {
    actionError = nil
    Task {
      if let error = await AndroidPairingModel.disconnect(device.id, host: host) {
        actionError = "\(device.name): \(error)"
      }
      await host.refreshDevices()
    }
  }

  /// Streaming the simulator this app runs in would mirror the screen into itself.
  private var devices: [RemoteDevice] {
    #if targetEnvironment(simulator)
      let own = ProcessInfo.processInfo.environment["SIMULATOR_UDID"]
      return host.devices.filter { $0.deviceHostLabel != nil || $0.id != own }
    #else
      return host.devices
    #endif
  }

  /// The computer's own devices first, then each device host; running first.
  private var groups: [(host: String?, devices: [RemoteDevice])] {
    let byHost = Dictionary(grouping: devices, by: \.deviceHostLabel)
    return byHost.keys
      .sorted { ($0 ?? "") < ($1 ?? "") }
      .map { key in
        let all = byHost[key] ?? []
        return (host: key, devices: all.filter(\.booted) + all.filter { !$0.booted })
      }
  }

  private func route(_ device: RemoteDevice) -> Route {
    .device(id: device.id, platform: device.platform, name: device.name, isTv: device.isTv)
  }

  private func isBooting(_ device: RemoteDevice) -> Bool {
    booting.contains(device.bootKey) || device.booting == true
  }

  /// Opens the device once it's up, as the Mac's Boot does.
  private func boot(_ device: RemoteDevice) {
    booting.insert(device.bootKey)
    actionError = nil
    Task {
      defer { booting.remove(device.bootKey) }
      do {
        let running = try await host.bootDevice(device)
        (stackPush ?? router.push)(route(running))
      } catch is CancellationError {
      } catch {
        actionError = "\(device.name): \(HostStore.describe(error))"
      }
    }
  }

  /// The Mac's header line: how many there are and how many run.
  private var summary: String {
    "\(devices.count) total · \(devices.filter(\.booted).count) running"
  }
}

/// One device: running or not, its name, the runtime it boots, and a
/// trailing control.
private struct DeviceListRow<Trailing: View>: View {
  @Environment(\.theme) private var theme
  let device: RemoteDevice
  let booting: Bool
  @ViewBuilder var trailing: Trailing

  init(device: RemoteDevice, booting: Bool, @ViewBuilder trailing: () -> Trailing = { EmptyView() }) {
    self.device = device
    self.booting = booting
    self.trailing = trailing()
  }

  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: device.isTv ? "appletv" : Icon.simulator)
        .font(.scaled(size: 17))
        .foregroundStyle(device.booted ? theme.text : theme.textMuted)
        .frame(width: TextScale.shared(26))
        .overlay(alignment: .bottomTrailing) {
          StatusDot(tone: device.booted ? .success : booting ? .warning : .muted, pulse: booting)
            .padding(2)
            .background(theme.bgSecondary, in: .circle)
            .offset(x: 4, y: 3)
        }
      VStack(alignment: .leading, spacing: 2) {
        Text(device.name)
          .font(.scaled(size: 16))
          .foregroundStyle(device.booted ? theme.text : theme.textSecondary)
          .lineLimit(1)
        Text(detail)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(1)
      }
      Spacer(minLength: 6)
      if device.capturing { Badge(label: "Live", tone: .success) }
      trailing
    }
    .accessibilityElement(children: .contain)
  }

  private var detail: String {
    if device.wireless == true {
      return [device.runtime, "Wi-Fi"].compactMap { $0.flatMap { $0.isEmpty ? nil : $0 } }.joined(separator: " · ")
    }
    let kind = device.platform == .ios ? "Simulator" : "Emulator"
    let runtime = device.runtime.flatMap { $0.isEmpty ? nil : $0 } ?? kind
    if device.booted { return runtime }
    return "\(runtime) · \(booting ? "Booting" : "Stopped")"
  }
}
