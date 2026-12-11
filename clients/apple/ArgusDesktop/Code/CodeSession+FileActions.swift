import AppKit
import ArgusCore
import ArgusEditor
import ArgusUI
import Foundation
import GroveKit

/// The Files tree's inline name field.
enum CodeTreeEdit: Equatable {
  /// A new file or folder in `parent` (`""` for the top of the worktree).
  case create(parent: String, folder: Bool)
  case rename(path: String, folder: Bool)
}

/// What a navigator menu acts on.
enum CodeFileTarget: Equatable {
  case file(String)
  case folder(String)
  /// The tree's empty space: the worktree itself.
  case root

  var path: String {
    switch self {
    case .file(let path), .folder(let path): path
    case .root: ""
    }
  }

  var isFolder: Bool { self != .file(path) }

  /// Where New File and Paste put things: a file's own folder.
  var folder: String {
    switch self {
    case .file(let path): CodeFileNames.parent(of: path)
    case .folder(let path): path
    case .root: ""
    }
  }

  var telemetry: MacTelemetryEvent.EditorFileTarget { isFolder ? .folder : .file }
}

/// A file copied or cut in a code view. Paste offers it while the pasteboard still holds what was put there.
struct CodeFileClipboard: Equatable {
  let sessionId: String
  let path: String
  let isFolder: Bool
  let cut: Bool
  let changeCount: Int
}

/// The navigator's file actions over the host's `files` commands: create, rename, duplicate,
/// delete, copy and paste. Open tabs follow a move and close on a delete.
extension CodeSession {
  /// The worktree is on this Mac, so Finder, the Trash and file URLs reach it.
  var filesAreLocal: Bool { store?.hostId(of: sessionId) == Hosts.local }

  // MARK: Inline names

  func beginCreate(in folder: String, isFolder: Bool) {
    showInTree(folder, expand: true)
    treeEditError = nil
    treeEdit = .create(parent: folder, folder: isFolder)
  }

  func beginRename(_ target: CodeFileTarget) {
    guard target != .root else { return }
    showInTree(CodeFileNames.parent(of: target.path), expand: true)
    treeSelection = target.path
    treeEditError = nil
    treeEdit = .rename(path: target.path, folder: target.isFolder)
  }

  func cancelTreeEdit() {
    treeEdit = nil
    treeEditError = nil
  }

  /// Return in the name field, or the field losing focus.
  func commitTreeEdit(_ typed: String) async {
    guard let edit = treeEdit else { return }
    switch edit {
    case .create(let parent, let folder):
      switch CodeFileNames.validate(typed, allowsSubfolders: true) {
      case .empty: cancelTreeEdit()
      case .invalid(let reason): treeEditError = reason
      case .valid(let name): await create(CodeFileNames.join(parent, name), folder: folder)
      }
    case .rename(let path, let folder):
      switch CodeFileNames.validate(typed, allowsSubfolders: false) {
      case .empty: cancelTreeEdit()
      case .invalid(let reason): treeEditError = reason
      case .valid(let name):
        let target = CodeFileNames.join(CodeFileNames.parent(of: path), name)
        guard target != path else { return cancelTreeEdit() }
        await rename(path, to: target, folder: folder)
      }
    }
  }

  private func create(_ path: String, folder: Bool) async {
    guard let store else { return }
    do {
      if try await store.request(
        ArgusProtocol.Commands.StatPath.self, .init(id: sessionId, relativePath: path), session: sessionId) != nil
      {
        treeEditError = "“\(CodeFileNames.name(of: path))” is already here."
        return
      }
      if folder {
        try await store.request(
          ArgusProtocol.Commands.MakeDirectory.self, .init(id: sessionId, relativePath: path), session: sessionId)
        emptyFolders.insert(path)
      } else {
        try await store.request(
          ArgusProtocol.Commands.WriteFileBytes.self, .init(id: sessionId, relativePath: path, data: ""),
          session: sessionId)
      }
      cancelTreeEdit()
      showInTree(path, expand: folder)
      treeSelection = path
      record(folder ? .newFolder : .newFile, folder ? .folder : .file, success: true)
      await filesChanged()
      if !folder {
        tabs.open(path, preview: false)
        navigate(to: path, source: .tree)
      }
    } catch {
      treeEditError = HostStore.describe(error)
      record(folder ? .newFolder : .newFile, folder ? .folder : .file, success: false)
    }
  }

  private func rename(_ path: String, to target: String, folder: Bool) async {
    guard let store else { return }
    do {
      try await store.request(
        ArgusProtocol.Commands.MovePath.self, .init(id: sessionId, from: path, to: target, exclusive: true),
        session: sessionId)
      cancelTreeEdit()
      followMove(from: path, to: target)
      treeSelection = target
      record(.rename, folder ? .folder : .file, success: true)
      await filesChanged()
    } catch {
      treeEditError = HostStore.describe(error)
      record(.rename, folder ? .folder : .file, success: false)
    }
  }

  // MARK: Duplicate, delete

  func duplicate(_ target: CodeFileTarget) async {
    guard target != .root, let store else { return }
    let parent = CodeFileNames.parent(of: target.path)
    let name = CodeFileNames.duplicate(
      of: CodeFileNames.name(of: target.path), isFolder: target.isFolder, taken: childNames(of: parent))
    let copy = CodeFileNames.join(parent, name)
    do {
      try await store.request(
        ArgusProtocol.Commands.CopyPath.self, .init(id: sessionId, from: target.path, to: copy), session: sessionId)
      if emptyFolders.contains(target.path) { emptyFolders.insert(copy) }
      treeSelection = copy
      record(.duplicate, target.telemetry, success: true)
      await filesChanged()
    } catch {
      record(.duplicate, target.telemetry, success: false)
      store.host.report(error, scope: "code.file_action")
    }
  }

  /// Asks first. On this Mac it goes to the Trash; on another computer it's gone for good, and the alert says so.
  func delete(_ target: CodeFileTarget) async {
    guard target != .root, let store else { return }
    let path = target.path
    let unsaved = tabs.paths(under: path).contains { files[$0]?.isDirty == true }
    let local = filesAreLocal
    guard Self.confirmDelete(name: CodeFileNames.name(of: path), folder: target.isFolder, local: local, unsaved: unsaved)
    else { return }
    do {
      if local {
        guard let root = await worktreePath() else { throw CodeError.offline }
        try FileManager.default.trashItem(at: URL(fileURLWithPath: root).appendingPathComponent(path), resultingItemURL: nil)
      } else {
        try await store.request(
          ArgusProtocol.Commands.RemovePath.self, .init(id: sessionId, relativePath: path), session: sessionId)
      }
      closeTabs(under: path)
      emptyFolders = emptyFolders.filter { !CodeFileNames.isInside($0, path) }
      expandedFolders = expandedFolders.filter { !CodeFileNames.isInside($0, path) }
      if let selection = treeSelection, CodeFileNames.isInside(selection, path) { treeSelection = nil }
      record(.delete, target.telemetry, success: true)
      await filesChanged()
    } catch {
      record(.delete, target.telemetry, success: false)
      store.host.report(error, scope: "code.file_action")
    }
  }

  private static func confirmDelete(name: String, folder: Bool, local: Bool, unsaved: Bool) -> Bool {
    let alert = NSAlert()
    let what = folder ? "“\(name)” and everything in it" : "“\(name)”"
    alert.messageText = local ? "Move \(what) to the Trash?" : "Delete \(what) permanently?"
    var notes: [String] = []
    if !local { notes.append("It's on another computer, so it can't go to the Trash. This can't be undone.") }
    if unsaved { notes.append("Your unsaved changes to it will be lost.") }
    alert.informativeText = notes.joined(separator: " ")
    alert.alertStyle = local ? .informational : .warning
    let button = alert.addButton(withTitle: local ? "Move to Trash" : "Delete")
    button.hasDestructiveAction = true
    alert.addButton(withTitle: "Cancel")
    return alert.runModal() == .alertFirstButtonReturn
  }

  // MARK: Clipboard

  /// Copy and Cut: Paste in the tree, plus the file itself for Finder (or its path elsewhere) on the pasteboard.
  func copyToClipboard(_ target: CodeFileTarget, cut: Bool) async {
    guard target != .root, let store else { return }
    let pasteboard = NSPasteboard.general
    pasteboard.clearContents()
    if filesAreLocal, let root = await worktreePath() {
      let url = URL(fileURLWithPath: root).appendingPathComponent(target.path)
      let item = NSPasteboardItem()
      item.setString(url.absoluteString, forType: .fileURL)
      item.setString(url.path, forType: .string)
      pasteboard.writeObjects([item])
    } else {
      pasteboard.setString(target.path, forType: .string)
    }
    store.fileClipboard = CodeFileClipboard(
      sessionId: sessionId, path: target.path, isFolder: target.isFolder, cut: cut,
      changeCount: pasteboard.changeCount)
    record(cut ? .cut : .copy, target.telemetry, success: true)
  }

  /// What Paste would put down here: whichever of the tree's copy and Finder's files reached the pasteboard last.
  var pasteable: CodePasteSource? {
    let pasteboard = NSPasteboard.general
    return CodePaste.source(clip: store?.fileClipboard, sessionId: sessionId, changeCount: pasteboard.changeCount) {
      pasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    }
  }

  func paste(into folder: String) async {
    switch pasteable {
    case .inApp(let clip): await paste(clip, into: folder)
    case .external(let urls): await paste(urls, into: folder)
    case nil: return
    }
  }

  /// A cut file moves (once), a copied one is copied, as `name copy` beside a namesake.
  private func paste(_ clip: CodeFileClipboard, into folder: String) async {
    guard let store else { return }
    if let refusal = CodePaste.refusal(into: folder, names: []) { return store.host.showError(refusal.localizedDescription) }
    let name = CodeFileNames.name(of: clip.path)
    let target: MacTelemetryEvent.EditorFileTarget = clip.isFolder ? .folder : .file
    var destination = CodeFileNames.join(folder, name)
    do {
      if clip.cut {
        guard destination != clip.path else { return }
        try await store.request(
          ArgusProtocol.Commands.MovePath.self, .init(id: sessionId, from: clip.path, to: destination, exclusive: true),
          session: sessionId)
        store.fileClipboard = nil
        followMove(from: clip.path, to: destination)
      } else {
        if childNames(of: folder).contains(name) {
          destination = CodeFileNames.join(
            folder, CodeFileNames.duplicate(of: name, isFolder: clip.isFolder, taken: childNames(of: folder)))
        }
        try await store.request(
          ArgusProtocol.Commands.CopyPath.self, .init(id: sessionId, from: clip.path, to: destination),
          session: sessionId)
      }
      showInTree(folder, expand: true)
      treeSelection = destination
      record(.paste, target, success: true, source: .inApp, count: 1)
      await filesChanged()
    } catch {
      record(.paste, target, success: false, source: .inApp, count: 1)
      store.host.report(error, scope: "code.file_action")
    }
  }

  func copyPath(_ target: CodeFileTarget, relative: Bool) async {
    if relative {
      Clipboard.copy(target.path)
    } else {
      guard let root = await worktreePath() else { return }
      Clipboard.copy(target == .root ? root : (root as NSString).appendingPathComponent(target.path))
    }
    record(relative ? .copyRelativePath : .copyPath, target.telemetry, success: true)
  }

  // MARK: Elsewhere

  func revealInFinder(_ target: CodeFileTarget) async {
    guard filesAreLocal, let root = await worktreePath() else { return }
    let url = target == .root ? URL(fileURLWithPath: root) : URL(fileURLWithPath: root).appendingPathComponent(target.path)
    NSWorkspace.shared.activateFileViewerSelecting([url])
    record(.reveal, target.telemetry, success: true)
  }

  /// A shell in the folder (a file's own folder), in the session's panel.
  func openTerminal(_ target: CodeFileTarget) {
    model?.openTerminal(session: sessionId, subDir: target.folder.isEmpty ? nil : target.folder)
    record(.openTerminal, target.telemetry, success: true)
  }

  /// The git panel's diff of a changed file.
  func showDiff(_ entry: StatusEntry) {
    if let workingCopy = model?.git.workspace(sessionId)?.workingCopy {
      Task { await workingCopy.select(entry) }
    }
    model?.navigate(.sessionGit(id: sessionId, view: .working))
  }

  // MARK: Following changes

  /// `from` moved to `to`: open tabs (unsaved edits and all), folders and the route go with it.
  func followMove(from: String, to: String) {
    expandedFolders = Set(expandedFolders.map { CodeFileNames.moved($0, from: from, to: to) ?? $0 })
    emptyFolders = Set(emptyFolders.map { CodeFileNames.moved($0, from: from, to: to) ?? $0 })
    for (old, new) in tabs.move(from: from, to: to) {
      guard let file = files[old] else { continue }
      let unsaved = file.isDirty ? file.document?.text : nil
      discard(old)
      open(new, source: nil).pendingText = unsaved
    }
    if let active = activeRoutePath, let moved = CodeFileNames.moved(active, from: from, to: to) {
      model?.navigate(.sessionCode(id: sessionId, path: moved, line: nil))
    }
  }

  /// A deleted file or folder: its tabs close without asking, and the route moves off them.
  func closeTabs(under path: String) {
    let active = activeRoutePath
    var next = active
    for closed in tabs.paths(under: path) {
      next = tabs.close(closed, active: next)
      discard(closed)
    }
    if let active, CodeFileNames.isInside(active, path) {
      model?.navigate(.sessionCode(id: sessionId, path: next, line: nil))
    }
  }

  /// Unsaved edits carried across a rename, as one undoable edit over what's on disk.
  func restoreUnsavedText(_ file: CodeFile, in document: EditorDocument) {
    guard let text = file.pendingText else { return }
    file.pendingText = nil
    guard text != document.text else { return }
    let end = document.position(of: (document.text as NSString).length)
    document.apply(edits: [(EditorRange(start: EditorPosition(line: 0, utf16Column: 0), end: end), text)], moveCaret: false)
  }

  private var activeRoutePath: String? {
    guard case .sessionCode(let id, let path?, _) = model?.route, id == sessionId else { return nil }
    return path
  }

  /// The tree, quick open and the Changes list catch up.
  func filesChanged() async {
    await loadFileList(force: true)
    gitStatusChanged()
  }

  /// Names directly inside `folder`, as the tree knows them.
  func childNames(of folder: String) -> Set<String> {
    let prefix = folder.isEmpty ? "" : folder + "/"
    var names = Set<String>()
    for path in fileList where path.hasPrefix(prefix) {
      if let name = path.dropFirst(prefix.count).split(separator: "/").first { names.insert(String(name)) }
    }
    for path in emptyFolders where path.hasPrefix(prefix) {
      if let name = path.dropFirst(prefix.count).split(separator: "/").first { names.insert(String(name)) }
    }
    return names
  }

  /// Switches the navigator to Files with `folder`'s ancestors (and itself) open.
  func showInTree(_ path: String, expand: Bool) {
    navigatorVisible = true
    navigatorMode = .files
    var parts = path.split(separator: "/").map(String.init)
    if !expand { parts = parts.dropLast() }
    var current = ""
    for part in parts {
      current = CodeFileNames.join(current, part)
      expandedFolders.insert(current)
    }
  }

  func record(
    _ action: MacTelemetryEvent.EditorFileAction, _ target: MacTelemetryEvent.EditorFileTarget, success: Bool,
    source: MacTelemetryEvent.EditorPasteSource? = nil, count: Int? = nil
  ) {
    MacTelemetry.capture(
      .editorFileAction(
        action: action, target: target, success: success, source: source,
        count: count.map(MacTelemetryEvent.pasteCountBucket)))
  }
}
