import ArgusCore
import ArgusUI
import GroveKit
import SwiftUI

/// The navigator's right-click menu for a file, a folder or the worktree, grouped as an editor's
/// file explorer has it. The Changes list leaves out creating and pasting.
struct CodeFileMenu: View {
  let code: CodeSession
  let target: CodeFileTarget
  var inChanges = false
  /// The changed file's git entry, for Show Diff in Git.
  var change: StatusEntry?

  var body: some View {
    let exists = change?.workdirStatus != .deleted
    if case .file(let path) = target {
      Button("Open File") { code.navigate(to: path, source: inChanges ? .changes : .tree) }
      if let change { Button("Show Diff in Git") { code.showDiff(change) } }
      Divider()
    }
    if !inChanges {
      Button("New File") { code.beginCreate(in: target.folder, isFolder: false) }
      Button("New Folder") { code.beginCreate(in: target.folder, isFolder: true) }
      Divider()
    }
    if exists {
      if code.filesAreLocal { Button("Reveal in Finder") { Task { await code.revealInFinder(target) } } }
      Button("Open in Terminal") { code.openTerminal(target) }
      Divider()
    }
    if target != .root, exists {
      Button("Cut") { Task { await code.copyToClipboard(target, cut: true) } }
      Button("Copy") { Task { await code.copyToClipboard(target, cut: false) } }
    }
    if !inChanges {
      Button("Paste") { Task { await code.paste(into: target.folder) } }
        .disabled(code.pasteable == nil)
    }
    Divider()
    Button("Copy Path") { Task { await code.copyPath(target, relative: false) } }
    if target != .root { Button("Copy Relative Path") { Task { await code.copyPath(target, relative: true) } } }
    if target != .root, exists {
      Divider()
      Button("Rename") { code.beginRename(target) }
      Button("Duplicate") { Task { await code.duplicate(target) } }
      Button(code.filesAreLocal ? "Move to Trash" : "Delete") { Task { await code.delete(target) } }
    }
  }
}

/// The tree's inline name field for a new file or folder or a rename: Return keeps the name, Escape
/// drops it, as does clicking away from an empty one. The stem starts selected, as in Finder.
struct CodeTreeNameField: View {
  @Environment(\.theme) private var theme
  let code: CodeSession
  let initial: String
  let isFolder: Bool
  @State private var text: String
  @State private var selection: TextSelection?
  @State private var done = false
  @FocusState private var focused: Bool

  init(code: CodeSession, initial: String, isFolder: Bool) {
    self.code = code
    self.initial = initial
    self.isFolder = isFolder
    _text = State(initialValue: initial)
    let stem = CodeFileNames.split(initial, isFolder: isFolder).stem
    _selection = State(initialValue: TextSelection(range: initial.startIndex..<initial.index(initial.startIndex, offsetBy: stem.count)))
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack(spacing: 6) {
        FileTypeIcon(path: text.isEmpty ? (isFolder ? "folder" : "file") : text, isDirectory: isFolder)
        TextField("", text: $text, selection: $selection, prompt: Text(isFolder ? "Folder name" : "File name"))
          .textFieldStyle(.plain)
          .focused($focused)
          .onSubmit(commit)
          .onExitCommand(perform: cancel)
          .padding(.horizontal, 4)
          .padding(.vertical, 1)
          .background(RoundedRectangle(cornerRadius: 4).fill(theme.bg))
          .overlay(
            RoundedRectangle(cornerRadius: 4).strokeBorder(code.treeEditError == nil ? theme.accent : theme.error))
      }
      if let error = code.treeEditError {
        Text(error)
          .foregroundStyle(theme.error)
          .font(.scaled(size: 11))
          .fixedSize(horizontal: false, vertical: true)
      }
    }
    .font(.scaled(size: 12))
    .onAppear { focused = true }
    .onChange(of: text) { if code.treeEditError != nil { code.treeEditError = nil } }
    .onChange(of: focused) { _, now in
      if !now, !done { commit() }
    }
  }

  private func commit() {
    Task {
      await code.commitTreeEdit(text)
      if code.treeEdit == nil { done = true }
    }
  }

  private func cancel() {
    done = true
    code.cancelTreeEdit()
  }
}
