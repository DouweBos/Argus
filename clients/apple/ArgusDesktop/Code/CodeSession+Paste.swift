import ArgusCore
import Foundation
import GroveKit

/// Paste of files and folders copied in Finder: copied straight from disk when the worktree is on this
/// Mac, uploaded through the host when it's on another computer. Never over anything already there.
extension CodeSession {
  func paste(_ urls: [URL], into folder: String) async {
    guard let store else { return }
    let isFolder = urls.map { (try? $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true }
    let target: MacTelemetryEvent.EditorFileTarget = isFolder.contains(true) ? .folder : .file
    do {
      if let refusal = CodePaste.refusal(into: folder, names: urls.map(\.lastPathComponent)) { throw refusal }
      let pasted =
        filesAreLocal
        ? try await copyFromDisk(urls, isFolder: isFolder, into: folder)
        : try await upload(urls, isFolder: isFolder, into: folder)
      showInTree(folder, expand: true)
      treeSelection = pasted.last
      record(.paste, target, success: true, source: .external, count: urls.count)
    } catch {
      record(.paste, target, success: false, source: .external, count: urls.count)
      if let error = error as? CodePasteError {
        store.host.showError(error.localizedDescription)
      } else {
        store.host.report(error, scope: "code.file_action")
      }
    }
    await filesChanged()
  }

  /// Taken names come from disk too, since the tree leaves ignored files out.
  private func copyFromDisk(_ urls: [URL], isFolder: [Bool], into folder: String) async throws -> [String] {
    guard let root = await worktreePath() else { throw CodeError.offline }
    let rootURL = URL(fileURLWithPath: root).resolvingSymlinksInPath()
    let folderURL = rootURL.appendingPathComponent(folder).resolvingSymlinksInPath()
    guard CodePaste.isInside(folderURL.path, rootURL.path) else { throw CodePasteError.outsideWorktree }
    for url in urls {
      // The parent resolved, not the item: a symlink is copied as the link it is.
      let source = url.deletingLastPathComponent().resolvingSymlinksInPath().appendingPathComponent(url.lastPathComponent)
      if CodePaste.isInside(folderURL.path, source.path) { throw CodePasteError.intoItself(url.lastPathComponent) }
    }
    let onDisk = (try? FileManager.default.contentsOfDirectory(atPath: folderURL.path)) ?? []
    let names = CodePaste.names(
      zip(urls, isFolder).map { ($0.lastPathComponent, $1) }, taken: childNames(of: folder).union(onDisk))
    let pairs = zip(urls, names).map { ($0, folderURL.appendingPathComponent($1)) }
    try await Task.detached {
      for (from, to) in pairs { try FileManager.default.copyItem(at: from, to: to) }
    }.value
    let pasted = names.map { CodeFileNames.join(folder, $0) }
    for (path, folder) in zip(pasted, isFolder) where folder { emptyFolders.insert(path) }
    return pasted
  }

  /// One `write_file_bytes` per file and a `make_directory` per folder, so empty ones arrive too.
  private func upload(_ urls: [URL], isFolder: [Bool], into folder: String) async throws -> [String] {
    guard let store else { throw CodeError.offline }
    let there =
      (try? await store.request(
        ArgusProtocol.Commands.ListDirectoryNames.self, .init(id: sessionId, relativePath: folder), session: sessionId))
      ?? []
    let names = CodePaste.names(
      zip(urls, isFolder).map { ($0.lastPathComponent, $1) }, taken: childNames(of: folder).union(there))
    let pasted = names.map { CodeFileNames.join(folder, $0) }
    let pairs = Array(zip(urls, pasted))
    let items = try await Task.detached {
      try pairs.flatMap { try CodePaste.uploads(of: $0, as: $1) }
    }.value
    let total = items.filter { $0.source != nil }.count
    if total > 1 { pasteProgress = (0, total) }
    defer { pasteProgress = nil }
    var done = 0
    for item in items {
      guard let source = item.source else {
        try await store.request(
          ArgusProtocol.Commands.MakeDirectory.self, .init(id: sessionId, relativePath: item.relativePath),
          session: sessionId)
        emptyFolders.insert(item.relativePath)
        continue
      }
      let data = try await Task.detached { try Data(contentsOf: source) }.value
      if data.count > CodePaste.maxUpload { throw CodePasteError.tooLarge(source.lastPathComponent) }
      try await store.request(
        ArgusProtocol.Commands.WriteFileBytes.self,
        .init(
          id: sessionId, relativePath: item.relativePath, data: data.base64EncodedString(),
          executable: item.executable ? true : nil),
        session: sessionId)
      done += 1
      if pasteProgress != nil { pasteProgress = (done, total) }
    }
    return pasted
  }
}
