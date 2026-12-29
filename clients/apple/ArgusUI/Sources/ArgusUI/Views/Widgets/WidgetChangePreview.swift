import ArgusCore
import ArgusKit
import SwiftUI

/// A widget change card's preview: the widget at each size it has, the command
/// still waiting for the user's yes, and on the phones how to put it on the Home Screen.
struct WidgetChangePreview: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  let preview: ArgusProtocol.WidgetPreview

  private static let scale: CGFloat = 0.5

  /// Approved since this version was saved, or no longer there: nothing is waiting.
  private var pendingCommand: String? {
    guard let command = preview.pendingCommand else { return nil }
    guard let live = host.customWidget(id: preview.widgetId) else { return host.customWidgetsLoaded ? nil : command }
    return live.status == .needsApproval ? command : nil
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(alignment: .top, spacing: 10) {
          ForEach(preview.sizes.ordered, id: \.self) { size in
            CustomWidgetCard(
              title: preview.title, view: preview.view, accent: preview.accent, sizes: preview.sizes, size: size,
              status: preview.status, scale: Self.scale)
          }
        }
      }
      if let pendingCommand {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          Image(systemName: "hand.raised")
            .font(.scaled(size: 11, weight: .semibold))
            .foregroundStyle(theme.warning)
          (Text("Waiting for your approval: ") + Text(pendingCommand).font(.scaled(size: 12, design: .monospaced)))
            .font(.scaled(size: 12))
            .foregroundStyle(theme.text)
            .lineLimit(3)
        }
      }
      #if os(iOS)
        Text(CustomWidgetText.addToHomeScreen)
          .font(.scaled(size: 12))
          .foregroundStyle(theme.textMuted)
          .fixedSize(horizontal: false, vertical: true)
      #endif
    }
  }
}
