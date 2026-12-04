import ArgusCore
import SwiftUI

/// Device Tools as the phone's sheet over a device's live screen.
public struct DeviceToolsSheet: View {
  @Environment(\.dismiss) private var dismiss
  @Environment(\.theme) private var theme
  @State private var model: DeviceToolsModel

  public init(model: DeviceToolsModel) {
    _model = State(initialValue: model)
  }

  public var body: some View {
    NavigationStack {
      DeviceToolsPanel(model: model)
        .background(theme.bg)
        .navigationTitle("Device Tools")
        #if os(iOS)
          .navigationBarTitleDisplayMode(.inline)
        #endif
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            Button("Done") { dismiss() }
          }
        }
    }
    .presentationDetents([.medium, .large])
  }
}
