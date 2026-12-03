import SwiftUI

/// Xcode's DeviceHub took the simulator's input: the picture still moves but
/// taps vanish, so say why and offer the restart that frees it.
public struct DeviceInputBlockedBanner: View {
  @Environment(\.deviceInputBlockedCopy) private var copy
  /// Control-tier: without it the banner only explains.
  let canRestart: Bool
  let restarting: Bool
  let onRestart: () -> Void

  public nonisolated static let message =
    "Xcode's DeviceHub is holding this simulator, so taps don't reach it. Quit DeviceHub, then restart the simulator."

  public init(canRestart: Bool, restarting: Bool, onRestart: @escaping () -> Void) {
    self.canRestart = canRestart
    self.restarting = restarting
    self.onRestart = onRestart
  }

  public var body: some View {
    let offersRestart = canRestart && !restarting
    Banner(
      text: copy.message, tone: .warning,
      title: restarting ? copy.restarting : nil,
      actionLabel: offersRestart ? copy.restart : nil,
      action: offersRestart ? onRestart : nil, wraps: true)
  }
}

/// The banner's words; an embedder for a different audience brings its own.
public struct DeviceInputBlockedCopy: Sendable, Equatable {
  public var message: String
  public var restart: String
  public var restarting: String

  public init(message: String, restart: String, restarting: String) {
    self.message = message
    self.restart = restart
    self.restarting = restarting
  }

  public static let argus = DeviceInputBlockedCopy(
    message: DeviceInputBlockedBanner.message, restart: "Restart simulator", restarting: "Restarting the simulator")
}

extension EnvironmentValues {
  @Entry public var deviceInputBlockedCopy: DeviceInputBlockedCopy = .argus
}
