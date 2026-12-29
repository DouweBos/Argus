import AppKit
import ArgusCore
import UniformTypeIdentifiers

/// Export Chat on the Mac: a save panel with a Markdown / JSON popup, then the host's rendering written to disk.
/// An open tab goes by agent id, a saved chat by repo root and history id.
@MainActor
enum ChatExporter {
  private static let formatKey = "argus:chatExport.format"

  static func export(store: HostStore, agentId: String? = nil, repoRoot: String? = nil, historyId: String? = nil) async {
    func render(_ format: ChatExportFormat) async throws -> HostStore.ChatFile {
      try await store.exportChat(agentId: agentId, repoRoot: repoRoot, historyId: historyId, format: format)
    }
    do {
      let remembered = lastFormat
      let first = try await render(remembered)
      let baseName = (first.fileName as NSString).deletingPathExtension
      guard let (url, format) = await choose(baseName: baseName, format: remembered) else { return }
      lastFormat = format
      let file = format == remembered ? first : try await render(format)
      try file.content.write(to: url, atomically: true, encoding: .utf8)
    } catch {
      let alert = NSAlert()
      alert.messageText = "Couldn't export the chat"
      alert.informativeText = HostStore.describe(error)
      alert.alertStyle = .warning
      alert.runModal()
    }
  }

  private static var lastFormat: ChatExportFormat {
    get { UserDefaults.standard.string(forKey: formatKey) == ChatExportFormat.json.rawValue ? .json : .markdown }
    set { UserDefaults.standard.set(newValue.rawValue, forKey: formatKey) }
  }

  private static func choose(baseName: String, format: ChatExportFormat) async -> (URL, ChatExportFormat)? {
    let panel = NSSavePanel()
    panel.title = "Export Chat"
    panel.canCreateDirectories = true
    panel.isExtensionHidden = false
    let picker = FormatPicker(panel: panel, baseName: baseName, format: format)
    panel.accessoryView = picker.view
    picker.apply()
    return await withCheckedContinuation { done in
      let finish: (NSApplication.ModalResponse) -> Void = { response in
        guard response == .OK, let url = panel.url else { return done.resume(returning: nil) }
        done.resume(returning: (url, picker.format))
      }
      if let window = NSApp.keyWindow {
        panel.beginSheetModal(for: window, completionHandler: finish)
      } else {
        finish(panel.runModal())
      }
    }
  }
}

/// The save panel's format popup; switching it swaps the file name's extension.
@MainActor
private final class FormatPicker: NSObject {
  private static let formats: [(ChatExportFormat, String, String)] = [
    (.markdown, "Markdown", "md"), (.json, "JSON", "json"),
  ]
  let view: NSView
  private let popup = NSPopUpButton(frame: .zero, pullsDown: false)
  private weak var panel: NSSavePanel?
  private let baseName: String
  private(set) var format: ChatExportFormat

  init(panel: NSSavePanel, baseName: String, format: ChatExportFormat) {
    self.panel = panel
    self.baseName = baseName
    self.format = format
    let label = NSTextField(labelWithString: "Format:")
    popup.addItems(withTitles: Self.formats.map(\.1))
    popup.selectItem(at: Self.formats.firstIndex { $0.0 == format } ?? 0)
    let row = NSStackView(views: [label, popup])
    row.orientation = .horizontal
    row.spacing = 8
    row.edgeInsets = NSEdgeInsets(top: 10, left: 20, bottom: 10, right: 20)
    view = row
    super.init()
    popup.target = self
    popup.action = #selector(changed)
  }

  @objc private func changed() {
    format = Self.formats[max(popup.indexOfSelectedItem, 0)].0
    apply()
  }

  func apply() {
    guard let panel, let ext = Self.formats.first(where: { $0.0 == format })?.2 else { return }
    let typed = (panel.nameFieldStringValue as NSString).deletingPathExtension
    panel.allowedContentTypes = [UTType(filenameExtension: ext) ?? .plainText]
    panel.nameFieldStringValue = "\(typed.isEmpty ? baseName : typed).\(ext)"
  }
}
