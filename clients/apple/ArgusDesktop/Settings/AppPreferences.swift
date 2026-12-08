import AppKit
import ArgusCore
import Observation
import SwiftUI

/// Appearance and agent defaults. The host keeps them for both desktop apps
/// (`HostPreferences`); this is the copy views read, in `UserDefaults`.
@MainActor
@Observable
final class AppPreferences {
  static let shared = AppPreferences()
  nonisolated static let colorThemeKey = "argus:color-theme"
  nonisolated static let showInMenuBarKey = "argus:menuBar.show"

  private enum Key {
    static let theme = "argus:theme"
    static let colorTheme = AppPreferences.colorThemeKey
    static let displaySize = "argus:ui-scale"
    static let permissionMode = "argus:settings.defaultPermissionMode"
    static let customEditors = "argus:settings.customEditors"
    static let editorFontName = "argus:editor.fontName"
    static let editorFontSize = "argus:editor.fontSize"
    static let editorTabWidth = "argus:editor.tabWidth"
    static let editorInsertSpaces = "argus:editor.insertSpaces"
    static let editorWrapLines = "argus:editor.wrapLines"
    static let editorShowInvisibles = "argus:editor.showInvisibles"
    static let editorInlineBlame = "argus:editor.inlineBlame"
    static let openFileLinksIn = "argus:editor.openFileLinksIn"
    static let markdownOpensIn = "argus:editor.markdownOpensIn"
    /// The boolean before the tri-state; read once to migrate.
    static let legacyEditorFormatOnSave = "argus:editor.formatOnSave"
    static let editorFormatOnSave = "argus:editor.formatOnSaveMode"
    static let languageServers = "argus:editor.languageServers"
    static let disabledLanguageServers = "argus:editor.languageServers.disabled"
    static let deviceName = "argus:device.name"
    static let showInMenuBar = AppPreferences.showInMenuBarKey
    static let usageLimitsInDetails = "argus:contextCard.usageLimits"
    static let pinUsageInSidebar = "argus:sidebar.pinUsage"
    static let shortcuts = "argus:keyboard.shortcuts"
    static let panelDock = "argus:panel.dock"
  }

  private let defaults: UserDefaults

  var theme: ThemePreference {
    didSet {
      defaults.set(theme.rawValue, forKey: Key.theme)
      applyTheme()
    }
  }

  /// Accent layered on the scheme; `Themed` reads it.
  var colorTheme: ColorTheme {
    didSet { defaults.set(colorTheme.rawValue, forKey: Key.colorTheme) }
  }

  var displaySize: DisplaySize {
    didSet {
      defaults.set(displaySize.rawValue, forKey: Key.displaySize)
      applyDisplaySize()
    }
  }

  /// Applied to every agent spawned without an explicit mode.
  var defaultPermissionMode: DefaultPermissionMode {
    didSet { defaults.set(defaultPermissionMode.rawValue, forKey: Key.permissionMode) }
  }

  /// This Mac's name, for it and its bundled host on the account; empty means the system name.
  var deviceName: String {
    didSet { defaults.set(deviceName, forKey: Key.deviceName) }
  }

  /// The name this Mac goes by: the setting, or the system's until one is set.
  var effectiveDeviceName: String {
    deviceName.isEmpty ? Self.systemDeviceName : deviceName
  }

  static var systemDeviceName: String {
    AccountDeviceKeys.memberName(Host.current().localizedName ?? "Mac")
  }

  /// The menu-bar item. Until it's set, off where an Argus Server is installed,
  /// so this Mac doesn't get two Argus icons.
  var showInMenuBar: Bool {
    didSet { defaults.set(showInMenuBar, forKey: Key.showInMenuBar) }
  }

  /// The session details card lists what's left of the front agent's plan limits.
  var showUsageLimitsInDetails: Bool {
    didSet { defaults.set(showUsageLimitsInDetails, forKey: Key.usageLimitsInDetails) }
  }

  /// The sidebar keeps the Usage button's session-limits card open above its foot.
  var pinUsageInSidebar: Bool {
    didSet { defaults.set(pinUsageInSidebar, forKey: Key.pinUsageInSidebar) }
  }

  /// Where the side panel docks: beside the centre or under it.
  var panelDock: PanelDock {
    didSet { defaults.set(panelDock.rawValue, forKey: Key.panelDock) }
  }

  /// Docks the side panel: the event to report, or nil when it's already there, so a change is counted once.
  func dock(_ dock: PanelDock, via: MacTelemetryEvent.PanelDockSource) -> MacTelemetryEvent? {
    guard panelDock != dock else { return nil }
    panelDock = dock
    return .panelDocked(position: dock, via: via)
  }

  /// Every command's key: the defaults with Settings → Keyboard's changes, which are all it stores.
  var shortcutKeymap: ShortcutKeymap {
    didSet {
      guard shortcutKeymap != oldValue else { return }
      defaults.set(shortcutKeymap.storage, forKey: Key.shortcuts)
      if defaults === UserDefaults.standard { applyEditorKeymap() }
    }
  }

  /// The host's `default_llm.model`, which Settings → LLM edits; empty means the runner's own default.
  var defaultLlmModel = ""
  /// The host's `default_llm.runner`; empty means Claude Code.
  var defaultLlmRunner = ""

  var customEditors: [CustomEditor] {
    didSet {
      defaults.set(try? JSONEncoder().encode(customEditors), forKey: Key.customEditors)
    }
  }

  // MARK: Editor

  /// The code view's font family; empty is the system monospaced font (SF Mono).
  var editorFontName: String {
    didSet { defaults.set(editorFontName, forKey: Key.editorFontName) }
  }

  var editorFontSize: Double {
    didSet { defaults.set(editorFontSize, forKey: Key.editorFontSize) }
  }

  /// `.editorconfig` wins over these two where it says something.
  var editorTabWidth: Int {
    didSet { defaults.set(editorTabWidth, forKey: Key.editorTabWidth) }
  }

  var editorInsertSpaces: Bool {
    didSet { defaults.set(editorInsertSpaces, forKey: Key.editorInsertSpaces) }
  }

  var editorWrapLines: Bool {
    didSet { defaults.set(editorWrapLines, forKey: Key.editorWrapLines) }
  }

  var editorShowInvisibles: Bool {
    didSet { defaults.set(editorShowInvisibles, forKey: Key.editorShowInvisibles) }
  }

  /// Who last changed the caret's line, after its last character.
  var editorInlineBlame: Bool {
    didSet { defaults.set(editorInlineBlame, forKey: Key.editorInlineBlame) }
  }

  /// Format before each save: with the project's formatter, else (Always) the language server's.
  var editorFormatOnSave: FormatOnSave {
    didSet { defaults.set(editorFormatOnSave.rawValue, forKey: Key.editorFormatOnSave) }
  }

  /// Where a file link in chat opens.
  var openFileLinksIn: FileLinkTarget {
    didSet { defaults.set(openFileLinksIn.rawValue, forKey: Key.openFileLinksIn) }
  }

  /// How a Markdown file first shows in the code view; each tab can switch.
  var markdownOpensIn: MarkdownViewMode {
    didSet { defaults.set(markdownOpensIn.rawValue, forKey: Key.markdownOpensIn) }
  }

  /// Language servers for the code view, all at once; `disabledLanguageServers` turns single ones off.
  var languageServersEnabled: Bool {
    didSet { defaults.set(languageServersEnabled, forKey: Key.languageServers) }
  }

  /// `SyntaxLanguage` raw values whose server stays off.
  var disabledLanguageServers: Set<String> {
    didSet { defaults.set(disabledLanguageServers.sorted(), forKey: Key.disabledLanguageServers) }
  }

  func languageServerEnabled(for language: String) -> Bool {
    languageServersEnabled && !disabledLanguageServers.contains(language)
  }

  var editorSettings: CodeEditorSettings {
    CodeEditorSettings(
      fontName: editorFontName.isEmpty ? nil : editorFontName, fontSize: editorFontSize, tabWidth: editorTabWidth,
      insertSpaces: editorInsertSpaces, wrapLines: editorWrapLines, showInvisibles: editorShowInvisibles)
  }

  init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
    theme = .sanitize(defaults.string(forKey: Key.theme))
    colorTheme = .sanitize(defaults.string(forKey: Key.colorTheme))
    displaySize = .sanitize(defaults.string(forKey: Key.displaySize))
    defaultPermissionMode = .sanitize(defaults.string(forKey: Key.permissionMode))
    deviceName = defaults.string(forKey: Key.deviceName) ?? ""
    // Registered rather than stored, so it follows a server installed later until it's set.
    defaults.register(defaults: [Key.showInMenuBar: !InstalledServer.isInstalled()])
    showInMenuBar = defaults.bool(forKey: Key.showInMenuBar)
    panelDock = PanelDock(rawValue: defaults.string(forKey: Key.panelDock) ?? "") ?? .right
    showUsageLimitsInDetails = defaults.object(forKey: Key.usageLimitsInDetails) as? Bool ?? true
    pinUsageInSidebar = defaults.bool(forKey: Key.pinUsageInSidebar)
    customEditors = CustomEditor.sanitize(defaults.data(forKey: Key.customEditors))
    editorFontName = defaults.string(forKey: Key.editorFontName) ?? ""
    editorFontSize = (defaults.object(forKey: Key.editorFontSize) as? Double).map { min(max($0, 8), 32) } ?? 13
    editorTabWidth = (defaults.object(forKey: Key.editorTabWidth) as? Int).map { min(max($0, 1), 16) } ?? 4
    editorInsertSpaces = defaults.object(forKey: Key.editorInsertSpaces) as? Bool ?? true
    editorWrapLines = defaults.bool(forKey: Key.editorWrapLines)
    editorShowInvisibles = defaults.bool(forKey: Key.editorShowInvisibles)
    editorInlineBlame = defaults.bool(forKey: Key.editorInlineBlame)
    editorFormatOnSave = Self.formatOnSave(in: defaults)
    openFileLinksIn = FileLinkTarget(rawValue: defaults.string(forKey: Key.openFileLinksIn) ?? "") ?? .argus
    markdownOpensIn = MarkdownViewMode(rawValue: defaults.string(forKey: Key.markdownOpensIn) ?? "") ?? .preview
    languageServersEnabled = defaults.object(forKey: Key.languageServers) as? Bool ?? true
    disabledLanguageServers = Set(defaults.stringArray(forKey: Key.disabledLanguageServers) ?? [])
    shortcutKeymap = ShortcutKeymap(
      definitions: ShortcutCommand.definitions,
      storage: defaults.dictionary(forKey: Key.shortcuts) as? [String: String] ?? [:])
    // The editor's keymap is process-wide; a test's own defaults leave it alone.
    if defaults === UserDefaults.standard { applyEditorKeymap() }
  }

  /// The tri-state, or the boolean it replaced: on (every save) is Always; off becomes Automatic,
  /// which only formats where the project itself configures a formatter.
  static func formatOnSave(in defaults: UserDefaults) -> FormatOnSave {
    if let mode = defaults.string(forKey: Key.editorFormatOnSave).flatMap(FormatOnSave.init(rawValue:)) {
      return mode
    }
    return defaults.object(forKey: Key.legacyEditorFormatOnSave) as? Bool == true ? .always : .automatic
  }

  /// Every window follows `NSApp.appearance`, sheets and popouts included.
  func applyTheme() {
    NSApp.appearance =
      switch theme {
      case .system: nil
      case .light: NSAppearance(named: .aqua)
      case .dark: NSAppearance(named: .darkAqua)
      }
  }

  // MARK: Display size

  /// How the body font compares to macOS's own 13pt.
  var textScale: CGFloat {
    switch displaySize {
    case .larger: 17 / 13
    case .large: 15 / 13
    case .default: 1
    case .small: 12 / 13
    case .smaller: 11 / 13
    }
  }

  /// macOS ignores Dynamic Type for text, so the step lands four ways: the
  /// control size, the default font every unstyled text inherits, the text
  /// scale, and `dynamicTypeSize` for views that read it.
  var dynamicTypeSize: DynamicTypeSize {
    switch displaySize {
    case .larger: .xxLarge
    case .large: .xLarge
    case .default: .large
    case .small: .medium
    case .smaller: .small
    }
  }

  /// The body font at this size; macOS's own body is 13pt.
  var bodyFont: Font {
    switch displaySize {
    case .default: .body
    default: .system(size: 13 * textScale)
    }
  }

  var controlSize: ControlSize {
    switch displaySize {
    case .larger, .large: .large
    case .default: .regular
    case .small: .small
    case .smaller: .mini
    }
  }
}

/// Settings → Editor → Format on save.
enum FormatOnSave: String, CaseIterable {
  /// Only files the project has a formatter for (Prettier, SwiftFormat, swift-format, …).
  case automatic
  /// Every file: the project's formatter, else the language server's.
  case always
  case never

  var title: String {
    switch self {
    case .automatic: "Automatic"
    case .always: "Always"
    case .never: "Never"
    }
  }
}

/// Settings → Appearance → Side panel position.
enum PanelDock: String, CaseIterable {
  case right, bottom

  var title: String {
    switch self {
    case .right: "Right"
    case .bottom: "Bottom"
    }
  }

  /// The toolbar's panel toggle, drawn where the panel sits.
  var symbol: String {
    switch self {
    case .right: "rectangle.righthalf.inset.filled"
    case .bottom: "rectangle.bottomhalf.inset.filled"
    }
  }

  var other: PanelDock { self == .right ? .bottom : .right }
}

/// A Markdown file in the code view: its text, the rendered page, or both side by side.
enum MarkdownViewMode: String, CaseIterable {
  case source, preview, split

  var title: String {
    switch self {
    case .source: "Source"
    case .preview: "Preview"
    case .split: "Split"
    }
  }
}

/// Where a chat file link opens.
enum FileLinkTarget: String, CaseIterable {
  /// The session's code view, at the line.
  case argus
  /// The app macOS opens the file with.
  case defaultApp = "default_app"

  var title: String {
    switch self {
    case .argus: "Argus"
    case .defaultApp: "Default App"
    }
  }
}
