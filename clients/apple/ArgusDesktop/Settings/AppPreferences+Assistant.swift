import ArgusCore
import Foundation

/// One Mac-only preference the assistant may read and change. The host's own
/// settings (theme, display size, …) reach it through the host instead.
@MainActor
struct AssistantPreference {
  let key: String
  /// As the host reads it: `boolean`, `string`, `number 8–32`, `one of "a", "b"`.
  let type: String
  let description: String
  let get: (AppPreferences) -> JSONValue
  /// False when the value doesn't fit.
  let set: (AppPreferences, JSONValue) -> Bool
}

@MainActor
extension AssistantPreference {
  static func bool(
    _ key: String, _ description: String, _ path: ReferenceWritableKeyPath<AppPreferences, Bool>
  ) -> Self {
    Self(
      key: key, type: "boolean", description: description,
      get: { .bool($0[keyPath: path]) },
      set: { prefs, value in
        guard case .bool(let b) = value else { return false }
        prefs[keyPath: path] = b
        return true
      })
  }

  static func number(
    _ key: String, _ description: String, _ range: ClosedRange<Double>,
    _ path: ReferenceWritableKeyPath<AppPreferences, Double>
  ) -> Self {
    Self(
      key: key, type: "number \(Int(range.lowerBound))–\(Int(range.upperBound))", description: description,
      get: { .number($0[keyPath: path]) },
      set: { prefs, value in
        guard case .number(let n) = value, range.contains(n) else { return false }
        prefs[keyPath: path] = n
        return true
      })
  }

  static func integer(
    _ key: String, _ description: String, _ range: ClosedRange<Int>,
    _ path: ReferenceWritableKeyPath<AppPreferences, Int>
  ) -> Self {
    Self(
      key: key, type: "integer \(range.lowerBound)–\(range.upperBound)", description: description,
      get: { .number(Double($0[keyPath: path])) },
      set: { prefs, value in
        guard case .number(let n) = value, n.rounded() == n, range.contains(Int(n)) else { return false }
        prefs[keyPath: path] = Int(n)
        return true
      })
  }

  static func string(
    _ key: String, _ description: String, _ path: ReferenceWritableKeyPath<AppPreferences, String>
  ) -> Self {
    Self(
      key: key, type: "string", description: description,
      get: { .string($0[keyPath: path]) },
      set: { prefs, value in
        guard case .string(let s) = value else { return false }
        prefs[keyPath: path] = s
        return true
      })
  }

  static func choice<T: RawRepresentable & CaseIterable>(
    _ key: String, _ description: String, _ path: ReferenceWritableKeyPath<AppPreferences, T>
  ) -> Self where T.RawValue == String {
    let values = T.allCases.map { "\"\($0.rawValue)\"" }.joined(separator: ", ")
    return Self(
      key: key, type: "one of \(values)", description: description,
      get: { .string($0[keyPath: path].rawValue) },
      set: { prefs, value in
        guard case .string(let s) = value, let choice = T(rawValue: s) else { return false }
        prefs[keyPath: path] = choice
        return true
      })
  }
}

extension AppPreferences {
  /// Every Mac-only preference the assistant can change, with the words it reads.
  static let assistantTable: [AssistantPreference] = [
    .string("editor_font_name", "Code view font family; empty is SF Mono.", \.editorFontName),
    .number("editor_font_size", "Code view font size in points.", 8...32, \.editorFontSize),
    .integer("editor_tab_width", "Spaces per tab in the code view; .editorconfig wins.", 1...16, \.editorTabWidth),
    .bool("editor_insert_spaces", "Tab key inserts spaces; .editorconfig wins.", \.editorInsertSpaces),
    .bool("editor_wrap_lines", "Wrap long lines in the code view.", \.editorWrapLines),
    .bool("editor_show_invisibles", "Show spaces, tabs and line ends in the code view.", \.editorShowInvisibles),
    .bool("editor_inline_blame", "Show who last changed the caret's line.", \.editorInlineBlame),
    .choice("editor_format_on_save", "Format files before saving.", \.editorFormatOnSave),
    .choice("open_file_links_in", "Where a file link in chat opens.", \.openFileLinksIn),
    .choice("markdown_opens_in", "How a Markdown file first shows in the code view.", \.markdownOpensIn),
    .bool("language_servers_enabled", "Language servers for the code view.", \.languageServersEnabled),
    .bool("show_in_menu_bar", "Argus's item in the macOS menu bar.", \.showInMenuBar),
    .bool("usage_limits_in_details", "Plan limits in the session details card.", \.showUsageLimitsInDetails),
    .bool("pin_usage_in_sidebar", "Session limits pinned above the sidebar's bottom row.", \.pinUsageInSidebar),
    .choice("panel_dock", "Where the side panel docks: beside the session or under it.", \.panelDock),
  ]

  var assistantPreferences: [ArgusProtocol.MacPreference] {
    Self.assistantTable.map {
      ArgusProtocol.MacPreference(key: $0.key, type: $0.type, description: $0.description, value: $0.get(self))
    }
  }

  /// Applies what fits; a key or value that doesn't is skipped.
  func applyAssistantPatch(_ patch: [String: JSONValue]) {
    for (key, value) in patch {
      guard let pref = Self.assistantTable.first(where: { $0.key == key }) else { continue }
      if !pref.set(self, value) {
        NSLog("[argus] assistant: ignored a value for %@", key)
      }
    }
  }
}
