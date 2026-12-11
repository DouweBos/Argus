import Foundation

/// What Paste in the Files tree puts down: the tree's own copy or cut, or files copied in Finder.
enum CodePasteSource: Equatable {
  case inApp(CodeFileClipboard)
  case external([URL])
}

/// One thing to send to another computer: a folder (`source` nil) or a file.
struct CodeUpload: Equatable {
  let relativePath: String
  let source: URL?
  var size = 0
  var executable = false
}

enum CodePasteError: LocalizedError, Equatable {
  case tooLarge(String)
  case intoItself(String)
  case intoGit
  case outsideWorktree

  var errorDescription: String? {
    switch self {
    case .tooLarge(let name):
      "“\(name)” is over 8 MB, too large to paste onto another computer."
    case .intoItself(let name): "“\(name)” can't be pasted into itself."
    case .intoGit: "Nothing can be pasted into “.git”; it belongs to git."
    case .outsideWorktree: "That folder leads outside the worktree."
    }
  }
}

/// Paste's choices, kept pure so they're testable.
enum CodePaste {
  /// A file sent to another computer goes in one gateway message, base64'd.
  static let maxUpload = 8 * 1024 * 1024

  /// Whichever reached the pasteboard last: the tree's copy while the pasteboard still holds it (and it's
  /// this session's), else files from Finder. Another session's local copy put its file on the pasteboard,
  /// so it pastes as an outside file.
  static func source(
    clip: CodeFileClipboard?, sessionId: String, changeCount: Int, fileURLs: () -> [URL]
  ) -> CodePasteSource? {
    if let clip, clip.changeCount == changeCount, clip.sessionId == sessionId { return .inApp(clip) }
    let urls = fileURLs()
    return urls.isEmpty ? nil : .external(urls)
  }

  /// Each name as it lands in a folder holding `taken`: a namesake gets `name copy`, never overwritten.
  static func names(_ items: [(name: String, isFolder: Bool)], taken: Set<String>) -> [String] {
    var taken = taken
    return items.map { item in
      let name =
        taken.contains(item.name) ? CodeFileNames.duplicate(of: item.name, isFolder: item.isFolder, taken: taken) : item.name
      taken.insert(name)
      return name
    }
  }

  /// Why nothing may land in `folder` (worktree-relative), if so.
  static func refusal(into folder: String, names: [String]) -> CodePasteError? {
    folder.split(separator: "/").contains(".git") || names.contains(".git") ? .intoGit : nil
  }

  /// Whether `destination` (an absolute folder) is `source` or inside it; both with symlinks resolved.
  static func isInside(_ destination: String, _ source: String) -> Bool {
    destination == source || destination.hasPrefix(source + "/")
  }

  /// A file or folder from Finder as uploads under `destination`, folders before what's in them.
  /// Symlinks are left out, since the host's file commands can't make one; a file over `maxUpload` throws.
  static func uploads(of url: URL, as destination: String, fileManager: FileManager = .default) throws -> [CodeUpload] {
    let keys: Set<URLResourceKey> = [.isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey, .isExecutableKey]
    let values = try url.resourceValues(forKeys: keys)
    if values.isSymbolicLink == true { return [] }
    guard values.isDirectory == true else {
      let size = values.fileSize ?? 0
      if size > maxUpload { throw CodePasteError.tooLarge(url.lastPathComponent) }
      return [CodeUpload(relativePath: destination, source: url, size: size, executable: values.isExecutable == true)]
    }
    var result = [CodeUpload(relativePath: destination, source: nil)]
    let children = try fileManager.contentsOfDirectory(at: url, includingPropertiesForKeys: Array(keys))
    for child in children.sorted(by: { $0.lastPathComponent < $1.lastPathComponent }) {
      result += try uploads(of: child, as: CodeFileNames.join(destination, child.lastPathComponent), fileManager: fileManager)
    }
    return result
  }
}
