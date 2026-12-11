import ArgusEditor
import ArgusSyntax
import Foundation

/// The code view's telemetry enums; the cases are in `MacTelemetryEvent`.
extension MacTelemetryEvent {
  /// Where a file was opened from.
  enum EditorOpenSource: String {
    case chatLink = "chat_link"
    case diff
    case blame
    case changes
    case tree
    case quickOpen = "quick_open"
    case search
    case diagnostic
    case definition
    /// A symbol picked in quick open.
    case symbol
    /// Back/forward, a restored tab, a deep link: no click opened it.
    case history
    /// A link followed in a Markdown preview.
    case markdownLink = "markdown_link"
  }

  enum EditorQuickOpenMode: String {
    case files
    case mixed
    case symbols
    case fileSymbols = "file_symbols"
    case line
  }

  enum EditorQuickOpenResult: String {
    case opened
    case dismissed
  }

  /// What formatted a save: the project's own tool, the language server, or nothing.
  enum EditorFormatter: String {
    case prettier
    case swiftformat
    case swiftFormat = "swift_format"
    case lsp
    case other
    case none
  }

  enum EditorConflictAction: String {
    case compare
    case keepMine = "keep_mine"
    case reload
  }

  /// A Files tree (or Changes list) right-click action.
  enum EditorFileAction: String {
    case newFile = "new_file"
    case newFolder = "new_folder"
    case rename
    case duplicate
    case delete
    case copy
    case cut
    case paste
    case copyPath = "copy_path"
    case copyRelativePath = "copy_relative_path"
    case reveal
    case openTerminal = "open_terminal"
  }

  /// Where a pasted file came from: the tree's own Copy or Cut, or Finder.
  enum EditorPasteSource: String {
    case inApp = "in_app"
    case external
  }

  /// How many things one paste put down.
  static func pasteCountBucket(_ count: Int) -> String {
    switch count {
    case ...1: "1"
    case ...5: "2-5"
    case ...20: "6-20"
    default: "21+"
    }
  }

  enum EditorFileTarget: String {
    case file
    case folder
  }

  enum EditorSearchScope: String {
    case file
    case worktree
  }

  enum EditorAskSource: String {
    case diagnostic
    case selection
  }

  /// A grammar's name, or `other` for a file none covers.
  static func languageName(_ language: SyntaxLanguage?) -> String {
    language?.telemetryName ?? "other"
  }

  static func fileSizeBucket(_ bytes: Int) -> String {
    switch bytes {
    case ..<10_000: "<10k"
    case ..<100_000: "<100k"
    case ..<1_000_000: "<1m"
    default: "1m+"
    }
  }
}

extension EditorCommand {
  /// `toggleLineComment` → `toggle_line_comment`.
  var telemetryName: String {
    rawValue.reduce(into: "") { name, character in
      if character.isUppercase { name += "_" + character.lowercased() } else { name.append(character) }
    }
  }
}
