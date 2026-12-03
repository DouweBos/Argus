import SwiftUI

/// Xcode's DeviceHub took the simulator's input: the picture still moves but
/// taps vanish, so say why and offer the restart that frees it.
public struct DeviceInputBlockedBanner: View {
  /// Control-tier: without it the banner only explains.
  let canRestart: Bool
  let restarting: Bool
  let onRestart: () -> Void

  public static let message =
    "Xcode's DeviceHub is holding this simulator, so taps don't reach it. Quit DeviceHub, then restart the simulator."

  public init(canRestart: Bool, restarting: Bool, onRestart: @escaping () -> Void) {
    self.canRestart = canRestart
    self.restarting = restarting
    self.onRestart = onRestart
  }

  public var body: some View {
    let offersRestart = canRestart && !restarting
    Banner(
      text: Self.message, tone: .warning,
      title: restarting ? "Restarting the simulator" : nil,
      actionLabel: offersRestart ? "Restart simulator" : nil,
      action: offersRestart ? onRestart : nil, wraps: true)
  }
}
