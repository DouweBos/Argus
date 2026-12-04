import ArgusKit
import Foundation
import Observation

/// Wireless debugging for an Android phone: pair with its 6-digit code, then
/// connect. Shared by the Mac's and the phone's Devices screens.
@MainActor
@Observable
public final class AndroidPairingModel {
  /// One phone on the network, with whichever of its two services it advertises.
  public struct Phone: Identifiable, Equatable, Sendable {
    public let id: String
    /// Shown while "Pair device with pairing code" is open.
    public var pairingAddress: String?
    /// Shown once Wireless debugging is on and the phone is paired.
    public var connectAddress: String?

    public init(id: String, pairingAddress: String? = nil, connectAddress: String? = nil) {
      self.id = id
      self.pairingAddress = pairingAddress
      self.connectAddress = connectAddress
    }

    /// `adb-R58M12345AB-AbCdEf` → `R58M12345AB`.
    public var label: String {
      let parts = id.split(separator: "-")
      return parts.count >= 2 && parts[0] == "adb" ? String(parts[1]) : id
    }
  }

  public enum Step: Equatable, Sendable { case pair, connect, done }

  public var pairingAddress = ""
  public var pairingCode = ""
  public var connectAddress = ""
  public private(set) var step: Step = .pair
  /// Nil until the first discovery; false when adb has no mDNS, so addresses are typed.
  public private(set) var discoveryAvailable: Bool?
  public private(set) var phones: [Phone] = []
  public private(set) var busy = false
  public private(set) var error: String?
  /// The serial of the phone connected by this flow.
  public private(set) var connectedSerial: String?
  /// The mDNS name of the phone being paired, to find its connect address.
  @ObservationIgnored private var pairingName: String?
  @ObservationIgnored private let backend: @MainActor () -> (any HostBackend)?

  public init(host: HostStore) {
    backend = { [weak host] in host?.backend }
  }

  /// A model with fixed state, for gallery stories.
  public init(
    step: Step, phones: [Phone], discoveryAvailable: Bool?, error: String? = nil,
    pairingAddress: String = "", pairingCode: String = "", connectAddress: String = ""
  ) {
    backend = { nil }
    self.step = step
    self.phones = phones
    self.discoveryAvailable = discoveryAvailable
    self.error = error
    self.pairingAddress = pairingAddress
    self.pairingCode = pairingCode
    self.connectAddress = connectAddress
  }

  public var canPair: Bool {
    !busy && !pairingAddress.trimmed.isEmpty
      && pairingCode.filter(\.isNumber).count == 6
  }

  public var canConnect: Bool { !busy && !connectAddress.trimmed.isEmpty }

  /// Polls mDNS while the sheet is open; phones come and go as their dialogs do.
  public func discover() async {
    while !Task.isCancelled {
      await discoverOnce()
      try? await Task.sleep(for: .seconds(2))
    }
  }

  public func discoverOnce() async {
    guard let backend = backend() else { return }
    guard
      let result = try? await backend.request(ArgusProtocol.Methods.DevicesAndroidDiscover.self, .init())
    else { return }
    discoveryAvailable = result.available
    phones = Self.group(result.services)
    if step == .connect, connectAddress.isEmpty, let name = pairingName,
      let address = phones.first(where: { $0.id == name })?.connectAddress
    {
      connectAddress = address
    }
  }

  /// Fill in a discovered phone: its pairing address, or its connect address once paired.
  public func choose(_ phone: Phone) {
    error = nil
    pairingName = phone.id
    if let address = phone.pairingAddress {
      pairingAddress = address
      step = .pair
    } else if let address = phone.connectAddress {
      connectAddress = address
      step = .connect
    }
  }

  /// Skip pairing for a phone this computer already trusts.
  public func skipToConnect() {
    error = nil
    step = .connect
  }

  public func pair() async {
    guard canPair, let backend = backend() else { return }
    busy = true
    error = nil
    defer { busy = false }
    do {
      _ = try await backend.request(
        ArgusProtocol.Methods.DevicesAndroidPair.self,
        .init(address: pairingAddress.trimmed, pairingCode: pairingCode.filter(\.isNumber)))
      step = .connect
      pairingCode = ""
      if connectAddress.isEmpty, let name = pairingName,
        let address = phones.first(where: { $0.id == name })?.connectAddress
      {
        connectAddress = address
      } else if connectAddress.isEmpty {
        // Same phone, different port: keep the IP so only the port is left to type.
        connectAddress = Self.host(of: pairingAddress.trimmed).map { "\($0):" } ?? ""
      }
    } catch {
      self.error = HostStore.describe(error)
    }
  }

  public func connect() async {
    guard canConnect, let backend = backend() else { return }
    busy = true
    error = nil
    defer { busy = false }
    do {
      let result = try await backend.request(
        ArgusProtocol.Methods.DevicesAndroidConnect.self, .init(address: connectAddress.trimmed))
      connectedSerial = result.serial
      step = .done
    } catch {
      self.error = HostStore.describe(error)
    }
  }

  /// Drop a phone connected over Wi-Fi; nil on success, the reason otherwise.
  public static func disconnect(_ serial: String, host: HostStore) async -> String? {
    guard let backend = host.backend else { return "Not connected to the computer." }
    do {
      _ = try await backend.request(ArgusProtocol.Methods.DevicesAndroidDisconnect.self, .init(serial: serial))
      return nil
    } catch {
      return HostStore.describe(error)
    }
  }

  /// One row per phone, in the order adb lists them.
  static func group(_ services: [ArgusProtocol.AndroidWirelessService]) -> [Phone] {
    var phones: [Phone] = []
    for service in services {
      let index = phones.firstIndex { $0.id == service.name } ?? {
        phones.append(Phone(id: service.name))
        return phones.count - 1
      }()
      if service.kind == .pairing {
        phones[index].pairingAddress = service.address
      } else {
        phones[index].connectAddress = service.address
      }
    }
    return phones
  }

  static func host(of address: String) -> String? {
    guard let colon = address.lastIndex(of: ":") else { return nil }
    let host = address[..<colon]
    return host.isEmpty ? nil : String(host)
  }
}

extension String {
  fileprivate var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
