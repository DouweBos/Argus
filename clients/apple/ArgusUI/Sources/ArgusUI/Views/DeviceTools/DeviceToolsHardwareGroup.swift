import ArgusCore
import SwiftUI

/// Lock/power, volume and a screenshot to share or copy.
struct DeviceToolsHardwareGroup: View {
  @Environment(\.theme) private var theme
  let model: DeviceToolsModel

  var body: some View {
    SettingsGroup("Hardware") {
      SettingsRow("Buttons", stacked: true) {
        HStack(spacing: 8) {
          ForEach(model.hardwareButtons, id: \.id) { button in
            Button(button.label) { Task { await model.press(button.id) } }
              .buttonStyle(.bordered)
              .controlSize(.small)
          }
        }
      }
      SettingsRow("Screenshot", stacked: model.screenshot != nil) {
        if let data = model.screenshot, let image = PlatformImage(data: data) {
          captured(Image(platformImage: image), image)
        } else {
          take
        }
      }
    }
  }

  private var take: some View {
    Button(model.capturing ? "Taking" : model.screenshot == nil ? "Take" : "Take Again") { Task { await model.takeScreenshot() } }
      .buttonStyle(.bordered)
      .controlSize(.small)
      .disabled(model.capturing)
  }

  private func captured(_ shown: Image, _ image: PlatformImage) -> some View {
    HStack(alignment: .top, spacing: 12) {
      shown
        .resizable()
        .scaledToFit()
        .frame(maxHeight: 120)
        .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
        .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.border))
        .accessibilityLabel("Device screenshot")
      VStack(alignment: .leading, spacing: 8) {
        ShareLink(item: shown, preview: SharePreview("Screenshot", image: shown)) {
          Label("Share", systemImage: Icon.share)
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
        Button("Copy") { copy(image) }
          .buttonStyle(.bordered)
          .controlSize(.small)
        take
      }
    }
  }

  private func copy(_ image: PlatformImage) {
    #if canImport(UIKit)
      UIPasteboard.general.image = image
    #else
      NSPasteboard.general.clearContents()
      NSPasteboard.general.writeObjects([image])
    #endif
  }
}
