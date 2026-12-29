import SwiftUI

/// A full-width capsule, as a sheet's closing pair of choices: the accent for the
/// one it invites, a quiet fill for the way out.
public struct CapsuleButtonStyle: ButtonStyle {
  let prominent: Bool

  public init(prominent: Bool) {
    self.prominent = prominent
  }

  public func makeBody(configuration: Configuration) -> some View {
    CapsuleButton(label: configuration.label, prominent: prominent, pressed: configuration.isPressed).clickable()
  }
}

private struct CapsuleButton<Label: View>: View {
  @Environment(\.theme) private var theme
  let label: Label
  let prominent: Bool
  let pressed: Bool

  var body: some View {
    label
      .font(.scaled(size: 16, weight: .semibold))
      .lineLimit(1)
      .frame(maxWidth: .infinity)
      .padding(.vertical, 14)
      .foregroundStyle(prominent ? theme.onAccent : theme.text)
      .background(prominent ? theme.accent : theme.bgTertiary, in: Capsule())
      .opacity(pressed ? 0.8 : 1)
      .contentShape(Capsule())
  }
}

extension ButtonStyle where Self == CapsuleButtonStyle {
  public static var capsule: CapsuleButtonStyle { CapsuleButtonStyle(prominent: true) }
  public static var capsuleSecondary: CapsuleButtonStyle { CapsuleButtonStyle(prominent: false) }
}
