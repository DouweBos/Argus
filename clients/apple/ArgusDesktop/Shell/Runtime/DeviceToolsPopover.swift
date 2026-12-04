import ArgusCore
import ArgusUI
import SwiftUI

/// The device toolbar's Tools button: appearance, location, permissions and
/// the rest of Device Tools in a popover.
struct DeviceToolsButton: View {
  @Environment(HostStore.self) private var store
  let deviceId: String
  let platform: RemotePlatform
  @State private var shown = false

  var body: some View {
    Button {
      shown.toggle()
    } label: {
      Image(systemName: "slider.horizontal.3").frame(width: 22, height: 22)
    }
    .buttonStyle(.argusBorderless)
    .help("Device tools")
    .accessibilityLabel("Device tools")
    .popover(isPresented: $shown, arrowEdge: .bottom) {
      DeviceToolsPopover(model: DeviceToolsModel(host: store, deviceId: deviceId, platform: platform))
    }
  }
}

struct DeviceToolsPopover: View {
  @Environment(\.theme) private var theme
  @State var model: DeviceToolsModel

  var body: some View {
    DeviceToolsPanel(model: model)
      .frame(width: 380)
      .frame(minHeight: 200, idealHeight: 560, maxHeight: 640)
      .background(theme.bg)
  }
}
