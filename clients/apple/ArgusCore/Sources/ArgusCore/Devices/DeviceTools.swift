import ArgusKit
import Foundation
import Observation

/// The Device Tools panel's state for one device: appearance, text size,
/// location, permissions, the foreground app, push and radios. Shared by the
/// Mac's popover and the phone's sheet.
@MainActor
@Observable
public final class DeviceToolsModel {
  public typealias Action = ArgusProtocol.DeviceToolAction
  public typealias Request = ArgusProtocol.DeviceToolRequest
  public typealias State = ArgusProtocol.DeviceToolState

  public let deviceId: String
  public let platform: RemotePlatform
  public private(set) var state: State?
  public private(set) var loading = false
  /// The action in flight; the panel disables everything while one runs.
  public private(set) var running: Action?
  public private(set) var error: String?
  /// One line after an action without visible state, like a sent push.
  public private(set) var notice: String?
  /// PNG of the last Screenshot, until the panel closes.
  public private(set) var screenshot: Data?
  public private(set) var capturing = false
  @ObservationIgnored private let backend: @MainActor () -> (any HostBackend)?

  public init(host: HostStore, deviceId: String, platform: RemotePlatform) {
    self.deviceId = deviceId
    self.platform = platform
    backend = { [weak host] in host?.backend }
  }

  /// Tools run on the host's own devices; a host without simulators can only refuse an iOS one.
  public nonisolated static func available(
    _ platform: RemotePlatform, _ features: ArgusProtocol.HostFeatures
  ) -> Bool {
    platform != .ios || features.iosSimulators
  }

  public func supports(_ action: Action) -> Bool {
    state?.supported.contains(action) ?? false
  }

  public var isRunning: Bool { running != nil }

  public func load() async {
    guard let backend = backend() else { return }
    loading = true
    defer { loading = false }
    do {
      state = try await backend.request(
        ArgusProtocol.Methods.DevicesToolState.self,
        .init(deviceId: deviceId, platform: .init(rawValue: platform.rawValue))
      ).state
      error = nil
    } catch {
      self.error = HostStore.describe(error)
    }
  }

  @discardableResult
  public func run(_ request: Request) async -> Bool {
    guard let backend = backend(), running == nil else { return false }
    running = request.action
    notice = nil
    defer { running = nil }
    do {
      state = try await backend.request(
        ArgusProtocol.Methods.DevicesTool.self,
        .init(deviceId: deviceId, platform: .init(rawValue: platform.rawValue), tool: request)
      ).state
      error = nil
      notice = Self.notice(for: request)
      return true
    } catch {
      self.error = HostStore.describe(error)
      return false
    }
  }

  public func setAppearance(_ value: ArgusProtocol.DeviceAppearance) async {
    await run(.init(action: .appearance, appearance: value))
  }

  public func setTextSize(_ value: ArgusProtocol.DeviceTextSize) async {
    await run(.init(action: .textSize, textSize: value))
  }

  public func setColorFilter(_ value: ArgusProtocol.DeviceColorFilter) async {
    await run(.init(action: .colorFilter, colorFilter: value))
  }

  public func setToggle(_ action: Action, _ enabled: Bool) async {
    await run(.init(action: action, enabled: enabled))
  }

  public func setLocation(latitude: Double, longitude: Double) async {
    await run(.init(action: .location, latitude: latitude, longitude: longitude))
  }

  public func permission(
    _ permission: ArgusProtocol.DevicePermission, _ change: ArgusProtocol.DevicePermissionChange
  ) async {
    await run(.init(action: .permission, permission: permission, change: change))
  }

  public func push(_ payload: String) async -> Bool {
    let trimmed = payload.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return false }
    return await run(.init(action: .push, payload: trimmed))
  }

  public func openURL(_ url: String) async -> Bool {
    let trimmed = url.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return false }
    return await run(.init(action: .openUrl, url: trimmed))
  }

  /// Lock/power and volume, which have no place on the toolbar.
  public var hardwareButtons: [(id: String, label: String)] {
    platform == .ios
      ? [("ios_power", "Lock"), ("ios_volume_up", "Volume Up"), ("ios_volume_down", "Volume Down")]
      : [("power", "Power"), ("volume_up", "Volume Up"), ("volume_down", "Volume Down")]
  }

  public func press(_ button: String) async {
    guard let backend = backend() else { return }
    do {
      _ = try await backend.request(
        ArgusProtocol.Methods.DevicesButton.self,
        .init(deviceId: deviceId, platform: .init(rawValue: platform.rawValue), button: button))
      error = nil
    } catch {
      self.error = HostStore.describe(error)
    }
  }

  public func takeScreenshot() async {
    guard let backend = backend(), !capturing else { return }
    capturing = true
    defer { capturing = false }
    do {
      let result = try await backend.request(
        ArgusProtocol.Methods.DevicesScreenshot.self,
        .init(deviceId: deviceId, platform: .init(rawValue: platform.rawValue)))
      screenshot = Data(base64Encoded: result.png)
      error = screenshot == nil ? "The screenshot couldn't be read." : nil
    } catch {
      self.error = HostStore.describe(error)
    }
  }

  nonisolated static func notice(for request: Request) -> String? {
    switch request.action {
    case .location: "Location set"
    case .clearLocation: "Location cleared"
    case .permission:
      switch request.change {
      case .grant: "Permission granted"
      case .revoke: "Permission revoked"
      default: "Permission reset"
      }
    case .terminateApp: "App terminated"
    case .relaunchApp: "App relaunched"
    case .push: "Notification sent"
    case .openUrl: "URL opened"
    default: nil
    }
  }

  #if DEBUG
    /// Gallery stories render the panel without a host.
    public func galleryFill(
      _ state: State, error: String? = nil, notice: String? = nil, screenshot: Data? = nil
    ) {
      self.state = state
      self.screenshot = screenshot
      self.error = error
      self.notice = notice
    }
  #endif
}

/// A named place for mock location.
public struct DeviceLocationPreset: Identifiable, Hashable, Sendable {
  public let name: String
  public let latitude: Double
  public let longitude: Double
  public var id: String { name }

  public static let all: [DeviceLocationPreset] = [
    .init(name: "San Francisco", latitude: 37.7749, longitude: -122.4194),
    .init(name: "New York", latitude: 40.7128, longitude: -74.0060),
    .init(name: "London", latitude: 51.5074, longitude: -0.1278),
    .init(name: "Amsterdam", latitude: 52.3676, longitude: 4.9041),
    .init(name: "Tokyo", latitude: 35.6762, longitude: 139.6503),
  ]

  /// Parses "lat, lng" (comma or space separated), in range, or nil.
  public static func parse(_ text: String) -> (latitude: Double, longitude: Double)? {
    let parts = text.split(whereSeparator: { $0 == "," || $0 == " " }).compactMap {
      Double($0.trimmingCharacters(in: .whitespaces))
    }
    guard parts.count == 2, (-90...90).contains(parts[0]), (-180...180).contains(parts[1])
    else { return nil }
    return (parts[0], parts[1])
  }
}

/// Labels the Mac, the phone and the gallery agree on.
public enum DeviceToolLabels {
  public static let colorFilters: [ArgusProtocol.DeviceColorFilter] = [
    .none, .grayscale, .redGreen, .greenRed, .blueYellow,
  ]

  /// The names iOS Settings uses.
  public static func colorFilter(_ filter: ArgusProtocol.DeviceColorFilter) -> String {
    switch filter {
    case .none: "Off"
    case .grayscale: "Grayscale"
    case .redGreen: "Red/Green (Protanopia)"
    case .greenRed: "Green/Red (Deuteranopia)"
    case .blueYellow: "Blue/Yellow (Tritanopia)"
    default: filter.rawValue
    }
  }

  public static func screenReader(_ platform: RemotePlatform) -> String {
    platform == .ios ? "VoiceOver" : "TalkBack"
  }

  public static func reduceMotionDetail(_ platform: RemotePlatform) -> String? {
    platform == .android ? "Turns every animation scale off." : nil
  }

  public static let textSizes: [ArgusProtocol.DeviceTextSize] = [.small, .default, .large, .extraLarge]

  public static func textSize(_ size: ArgusProtocol.DeviceTextSize) -> String {
    switch size {
    case .small: "Small"
    case .default: "Default"
    case .large: "Large"
    case .extraLarge: "Extra Large"
    default: size.rawValue
    }
  }

  public static func permission(_ permission: ArgusProtocol.DevicePermission) -> String {
    switch permission {
    case .camera: "Camera"
    case .microphone: "Microphone"
    case .photos: "Photos"
    case .contacts: "Contacts"
    case .calendar: "Calendar"
    case .location: "Location"
    case .notifications: "Notifications"
    default: permission.rawValue
    }
  }

  public static func permissionIcon(_ permission: ArgusProtocol.DevicePermission) -> String {
    switch permission {
    case .camera: "camera"
    case .microphone: "mic"
    case .photos: "photo"
    case .contacts: "person.crop.circle"
    case .calendar: "calendar"
    case .location: "location"
    case .notifications: "bell"
    default: "lock"
    }
  }
}
