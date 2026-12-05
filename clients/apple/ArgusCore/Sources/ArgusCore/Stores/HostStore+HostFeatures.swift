import ArgusKit
import Foundation

extension ArgusProtocol.HostFeatures {
  /// What a host from before the flags has: those only ever ran on a Mac.
  public static let mac = ArgusProtocol.HostFeatures(
    platform: "darwin", iosSimulators: true, xcode: true, keepAwake: true, macAppMirroring: true,
    handoff: true, macPreferences: true)
}

extension HostStore {
  /// Fetch this device's grants and the computer's features. Returns the
  /// grants, or nil when the computer couldn't be asked.
  @discardableResult
  public func refreshGrants() async -> [String]? {
    guard let backend,
      let result = try? await backend.request(ArgusProtocol.Methods.DeviceCapabilities.self, .init())
    else { return nil }
    capabilities = result.capabilities
    hostFeatures = result.host ?? .mac
    return result.capabilities
  }
}
