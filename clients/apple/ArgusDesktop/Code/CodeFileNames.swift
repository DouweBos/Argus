import Foundation

/// Worktree-relative path arithmetic for the Files tree's actions. Pure, so it's testable.
enum CodeFileNames {
  /// `""` for something at the top of the worktree.
  static func parent(of path: String) -> String {
    guard let slash = path.lastIndex(of: "/") else { return "" }
    return String(path[..<slash])
  }

  static func name(of path: String) -> String {
    guard let slash = path.lastIndex(of: "/") else { return path }
    return String(path[path.index(after: slash)...])
  }

  static func join(_ parent: String, _ name: String) -> String {
    parent.isEmpty ? name : "\(parent)/\(name)"
  }

  /// Where `path` ends up when `from` moves to `to`: itself or anything inside it; nil for anything else.
  static func moved(_ path: String, from: String, to: String) -> String? {
    if path == from { return to }
    guard path.hasPrefix(from + "/") else { return nil }
    return to + path.dropFirst(from.count)
  }

  static func isInside(_ path: String, _ folder: String) -> Bool {
    folder.isEmpty || path == folder || path.hasPrefix(folder + "/")
  }

  /// A name's stem and extension as Finder splits them: `a.test.ts` is `a.test` + `.ts`; a folder or a
  /// dotfile like `.env` is all stem.
  static func split(_ name: String, isFolder: Bool) -> (stem: String, ext: String) {
    guard !isFolder, let dot = name.lastIndex(of: "."), dot != name.startIndex else { return (name, "") }
    return (String(name[..<dot]), String(name[dot...]))
  }

  /// Finder's copy names: `name copy.ext`, then `name copy 2.ext`, … — the first `taken` doesn't hold.
  static func duplicate(of name: String, isFolder: Bool, taken: Set<String>) -> String {
    let (stem, ext) = split(name, isFolder: isFolder)
    let first = "\(stem) copy\(ext)"
    if !taken.contains(first) { return first }
    var number = 2
    while taken.contains("\(stem) copy \(number)\(ext)") { number += 1 }
    return "\(stem) copy \(number)\(ext)"
  }

  enum Validation: Equatable {
    /// Nothing typed: drop the edit.
    case empty
    case valid(String)
    case invalid(String)
  }

  /// What the user typed into the tree. New files and folders may name subfolders (`src/new.ts`),
  /// as VS Code allows; a rename stays in its folder.
  static func validate(_ typed: String, allowsSubfolders: Bool) -> Validation {
    let name = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !name.isEmpty else { return .empty }
    if !allowsSubfolders, name.contains("/") { return .invalid("A name can't contain “/”.") }
    let parts = name.split(separator: "/", omittingEmptySubsequences: false)
    if name.hasPrefix("/") || parts.contains(where: { $0.isEmpty }) {
      return .invalid("That isn't a valid name.")
    }
    if parts.contains(where: { $0 == "." || $0 == ".." }) { return .invalid("A name can't be “.” or “..”.") }
    if parts.contains(where: { $0 == ".git" }) { return .invalid("“.git” belongs to git.") }
    return .valid(name)
  }
}
