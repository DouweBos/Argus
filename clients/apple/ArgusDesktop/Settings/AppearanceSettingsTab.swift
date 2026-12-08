import ArgusCore
import ArgusUI
import SwiftUI

/// Colour scheme, colour theme and how large the interface is drawn.
struct AppearanceSettingsTab: View {
  @Environment(DesktopModel.self) private var model
  @State private var prefs = AppPreferences.shared

  /// Through the model, so the change is counted once as `mac_panel_docked`.
  private var panelDock: Binding<PanelDock> {
    Binding(get: { prefs.panelDock }, set: { model.setPanelDock($0, via: .settings) })
  }

  var body: some View {
    SettingsPage {
      VStack(alignment: .leading, spacing: 8) {
        SettingsGroupTitle("Colour scheme")
        ColorSchemeCards(selection: $prefs.theme.tracked(.theme), colorTheme: prefs.colorTheme)
      }
      VStack(alignment: .leading, spacing: 8) {
        SettingsGroupTitle("Colour theme")
        ColorThemeCards(selection: $prefs.colorTheme.tracked(.colorTheme))
      }
      SettingsGroup("Interface") {
        SettingsRow(
          "Display size", description: "Scale the entire UI larger for readability or smaller for more space."
        ) {
          Picker("Display size", selection: $prefs.displaySize.tracked(.displaySize)) {
            ForEach(DisplaySize.allCases, id: \.self) { Text($0.label).tag($0) }
          }
          .pickerStyle(.segmented)
        }
        SettingsRow(
          "Side panel position",
          description: "Dock the side panel and all its tabs beside the agent, or along the bottom for more width."
        ) {
          Picker("Side panel position", selection: panelDock) {
            ForEach(PanelDock.allCases, id: \.self) { Text($0.title).tag($0) }
          }
          .pickerStyle(.segmented)
        }
        SettingsToggleRow(
          "Show usage limits in agent details",
          description: "List what's left of the agent's plan limits in the session details card.",
          isOn: $prefs.showUsageLimitsInDetails.tracked(.usageLimitsInDetails))
        SettingsToggleRow(
          "Pin usage limits to the sidebar",
          description: "Keep each account's current session limit, with its pace, above the sidebar's bottom row.",
          isOn: $prefs.pinUsageInSidebar.tracked(.pinUsageInSidebar))
      }
    }
  }
}
