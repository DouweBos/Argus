import AppKit
import ArgusCore
import ArgusKit

/// The assistant's window id; one window, whichever way it's summoned.
let assistantWindowId = "assistant"

extension DesktopModel {
  /// Brings up the assistant's panel and, with `text`, asks it that.
  func askAssistant(_ text: String? = nil, via surface: ArgusProtocol.AssistantSurface) {
    openSceneWindow?(assistantWindowId)
    Task {
      let opened: ArgusProtocol.OpenedAssistant?
      if let current = store.assistant {
        opened = current
      } else {
        opened = await store.openAssistant(surface: surface)
      }
      guard let opened, let text = text?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty
      else { return }
      await store.sendMessage(agentId: opened.agentId, message: text)
    }
  }

  /// A screen the assistant asked for: a route, or `/settings/:page` for a Settings tab.
  func showAssistantRoute(_ path: String) {
    let parts = path.split(separator: "/").map(String.init)
    if parts.first == "settings" {
      if let tab = parts.dropFirst().first.flatMap(SettingsTab.init(rawValue:)) { settingsTab = tab }
      openSettingsWindow?()
      return
    }
    guard let route = ArgusRoute(path: path) else { return }
    openSceneWindow?("main")
    navigate(route)
  }
}
