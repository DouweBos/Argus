import AppKit
import ArgusUI
import GroveKit
import GroveUIKit
import SwiftUI

/// The code view's left column: the session's changed files (the default),
/// the worktree's tree, or worktree search. No background of its own, so it
/// sits on the canvas of whichever pane holds it and stays below the toolbar.
struct CodeNavigator: View {
  @Environment(\.theme) private var theme
  @Bindable var code: CodeSession
  let activePath: String?

  var body: some View {
    VStack(spacing: 0) {
      modeTabs
      Rectangle().fill(theme.border).frame(height: 1)
      switch code.navigatorMode {
      case .changes: CodeChangesList(code: code, activePath: activePath)
      case .files: CodeFilesTree(code: code, activePath: activePath)
      case .search: CodeSearchView(code: code)
      }
    }
  }

  /// Quiet text tabs; icons alone when the column is too narrow for the titles.
  private var modeTabs: some View {
    ViewThatFits(in: .horizontal) {
      tabs(titled: true)
      tabs(titled: false)
    }
    .padding(.horizontal, 8)
    .frame(height: 34)
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func tabs(titled: Bool) -> some View {
    HStack(spacing: 2) {
      ForEach(CodeNavigatorMode.allCases, id: \.self) { mode in
        Button {
          code.navigatorMode = mode
        } label: {
          if titled {
            Text(mode.title)
          } else {
            Image(systemName: mode.symbol).accessibilityLabel(mode.title)
          }
        }
        .buttonStyle(QuietTabButtonStyle(selected: code.navigatorMode == mode))
        .help(mode.title)
        .accessibilityAddTraits(code.navigatorMode == mode ? .isSelected : [])
      }
    }
    .fixedSize()
  }
}

extension CodeNavigatorMode {
  fileprivate var symbol: String {
    switch self {
    case .files: Icon.folder
    case .search: Icon.search
    case .changes: "plusminus"
    }
  }
}

/// The navigator's lists: compact rows straight on the canvas, no source-list material.
extension View {
  func navigatorList() -> some View {
    listStyle(.inset)
      .scrollContentBackground(.hidden)
      .environment(\.defaultMinListRowHeight, 22)
  }
}

/// A navigator row's highlight: the sidebar's quiet fill when selected, fainter on hover.
struct NavigatorRowHighlight: ViewModifier {
  @Environment(\.theme) private var theme
  let selected: Bool
  @State private var hovering = false

  func body(content: Content) -> some View {
    content
      .onHover { hovering = $0 }
      .clickable()
      .listRowBackground(
        RoundedRectangle(cornerRadius: 6)
          .fill(selected || hovering ? theme.selection.opacity(selected ? 1 : 0.55) : .clear)
          .padding(.horizontal, 6))
  }
}

/// What the session changed, as the git panel's working copy has it.
private struct CodeChangesList: View {
  let code: CodeSession
  let activePath: String?

  var body: some View {
    let entries = code.changedEntries
    List(entries) { entry in
      CodeFileRow(
        path: entry.path, selected: entry.path == activePath, status: Self.status(entry),
        open: { code.navigate(to: entry.path, source: .changes) }, pin: { code.pin(entry.path) }
      )
      .contextMenu { CodeFileMenu(code: code, target: .file(entry.path), inChanges: true, change: entry) }
    }
    .navigatorList()
    .overlay {
      if entries.isEmpty {
        QuietEmptyState(icon: "checkmark.circle", title: "No changes", message: "Files the session changes show here.")
      }
    }
  }

  static func status(_ entry: StatusEntry) -> FileStatus {
    entry.isConflicted ? .conflicted : entry.workdirStatus != .unmodified ? entry.workdirStatus : entry.indexStatus
  }
}

/// Every file git sees in the worktree (tracked, plus untracked that aren't ignored). Right-click for
/// file actions; Return or F2 renames the row last clicked; ⌘C and ⌘X copy and cut it, ⌘V pastes there.
private struct CodeFilesTree: View {
  let code: CodeSession
  let activePath: String?
  @FocusState private var focused: Bool

  var body: some View {
    List {
      CodeTreeRows(nodes: code.fileTree, parent: "", code: code, activePath: activePath)
    }
    .navigatorList()
    .contextMenu { CodeFileMenu(code: code, target: .root) }
    .focusable()
    .focusEffectDisabled()
    .focused($focused)
    .onKeyPress(keys: [.return, Self.f2]) { _ in
      guard code.treeEdit == nil, let target = selectedTarget else { return .ignored }
      code.beginRename(target)
      return .handled
    }
    .onKeyPress(characters: CharacterSet(charactersIn: "cxv"), phases: .down) { press in
      guard press.modifiers == .command, code.treeEdit == nil else { return .ignored }
      if press.characters == "v" {
        guard code.pasteable != nil else { return .ignored }
        Task { await code.paste(into: (selectedTarget ?? .root).folder) }
      } else {
        guard let target = selectedTarget else { return .ignored }
        Task { await code.copyToClipboard(target, cut: press.characters == "x") }
      }
      return .handled
    }
    .safeAreaInset(edge: .top, spacing: 0) {
      if let progress = code.pasteProgress {
        ProgressView(value: Double(progress.done), total: Double(progress.total)) {
          Text("Pasting \(progress.done) of \(progress.total) files").font(.scaled(size: 11))
        }
        .controlSize(.small)
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
      }
    }
    .onChange(of: activePath) { _, path in code.treeSelection = path }
    .overlay {
      if code.fileTree.isEmpty, code.treeEdit == nil {
        if code.fileListLoading {
          ProgressView().controlSize(.small)
        } else {
          QuietEmptyState(icon: Icon.file, title: "No files")
        }
      }
    }
    .task { await code.loadFileList() }
  }

  private static let f2 = KeyEquivalent(Character(UnicodeScalar(NSF2FunctionKey)!))

  private var selectedTarget: CodeFileTarget? {
    guard let path = code.treeSelection ?? activePath else { return nil }
    return code.fileList.contains(path) ? .file(path) : .folder(path)
  }
}

/// One level of the Files tree; folders remember whether they're open so their icon can follow.
/// The inline name field for something new in `parent` leads its level.
private struct CodeTreeRows: View {
  let nodes: [CodeTreeNode]
  let parent: String
  @Bindable var code: CodeSession
  let activePath: String?

  var body: some View {
    if case .create(parent, let folder) = code.treeEdit {
      CodeTreeNameField(code: code, initial: "", isFolder: folder)
    }
    ForEach(nodes) { node in
      if let children = node.children {
        DisclosureGroup(isExpanded: expanded(node.path)) {
          CodeTreeRows(nodes: children, parent: node.path, code: code, activePath: activePath)
        } label: {
          if code.treeEdit == .rename(path: node.path, folder: true) {
            CodeTreeNameField(code: code, initial: node.name, isFolder: true)
          } else {
            HStack(spacing: 6) {
              FileTypeIcon(path: node.path, isDirectory: true, isExpanded: code.expandedFolders.contains(node.path))
              Text(node.name).lineLimit(1)
              Spacer(minLength: 0)
            }
            .font(.scaled(size: 12))
            .contentShape(Rectangle())
            .simultaneousGesture(TapGesture().onEnded { code.treeSelection = node.path })
            .modifier(NavigatorRowHighlight(selected: code.treeSelection == node.path))
            .contextMenu { CodeFileMenu(code: code, target: .folder(node.path)) }
          }
        }
      } else if code.treeEdit == .rename(path: node.path, folder: false) {
        CodeTreeNameField(code: code, initial: node.name, isFolder: false)
      } else {
        CodeFileRow(
          path: node.path, selected: node.path == (code.treeSelection ?? activePath), showsDirectory: false,
          open: {
            code.treeSelection = node.path
            code.navigate(to: node.path, source: .tree)
          },
          pin: { code.pin(node.path) }
        )
        .contextMenu {
          CodeFileMenu(code: code, target: .file(node.path), change: code.changedEntries.first { $0.path == node.path })
        }
      }
    }
  }

  private func expanded(_ path: String) -> Binding<Bool> {
    Binding(
      get: { code.expandedFolders.contains(path) },
      set: { open in
        if open { code.expandedFolders.insert(path) } else { code.expandedFolders.remove(path) }
      })
  }
}

/// A file in a navigator list: single click previews it, double click keeps the tab.
struct CodeFileRow: View {
  @Environment(\.theme) private var theme
  let path: String
  let selected: Bool
  var status: FileStatus?
  var showsDirectory = true
  let open: () -> Void
  let pin: () -> Void

  var body: some View {
    HStack(spacing: 6) {
      FileTypeIcon(path: path)
      Text((path as NSString).lastPathComponent).lineLimit(1)
      if showsDirectory {
        Text((path as NSString).deletingLastPathComponent)
          .foregroundStyle(theme.textSecondary)
          .lineLimit(1)
          .truncationMode(.head)
      }
      Spacer(minLength: 0)
      if let status { GitFileStatusBadge(status: status).argusGitUI() }
    }
    .font(.scaled(size: 12))
    .contentShape(Rectangle())
    .gesture(TapGesture(count: 2).onEnded(pin))
    .simultaneousGesture(TapGesture().onEnded(open))
    .modifier(NavigatorRowHighlight(selected: selected))
    .help(path)
  }
}
