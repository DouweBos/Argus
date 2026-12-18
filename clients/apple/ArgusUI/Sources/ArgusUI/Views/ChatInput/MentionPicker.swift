import ArgusKit
import Foundation

/// The composer's `@`-mention picker, caret-aware: search mode lists matching
/// teammates, then directories, then files; browse mode lists one directory
/// from the host. See spec/components/mention-picker.md and
/// spec/composites/teammate-mentions.md.
public enum MentionPicker {
  public static let maxResults = 12
  static let maxDirectories = 6
  static let maxTeammates = 4

  /// A teammate the picker can offer: `@handle` brings it into the chat.
  public struct Teammate: Equatable, Sendable {
    public var teammate: ArgusProtocol.Teammate
    public var id: String { teammate.id }
    public var handle: String { teammate.handle }
    public var name: String { teammate.name }
    /// Paused: no duties run, but it can still be asked.
    public var paused: Bool { !teammate.enabled }

    public init(_ teammate: ArgusProtocol.Teammate) { self.teammate = teammate }

    public static func == (a: Teammate, b: Teammate) -> Bool {
      a.id == b.id && a.handle == b.handle && a.name == b.name && a.paused == b.paused
    }
  }

  /// The `@token` the caret sits in. `start` is the UTF-16 offset of the `@`.
  public struct Context: Equatable, Sendable {
    public var query: String
    public var start: Int

    public init(query: String, start: Int) {
      self.query = query
      self.start = start
    }
  }

  /// The picker as it opens on `@query` over these files and teammates: header and rows.
  public static func preview(
    files: [String], teammates: [ArgusProtocol.Teammate], query: String
  ) -> (header: String, items: [Item]) {
    let items = search(
      files: files, directories: directories(of: files), teammates: teammates.map(Teammate.init), query: query)
    return (header(for: Context(query: query, start: 0), items: items), items)
  }

  public struct Item: Equatable, Sendable, Identifiable {
    public var display: String
    /// The parent directory in search mode.
    public var hint: String?
    public var isDirectory: Bool
    /// "Link this directory" — the browsed directory itself.
    public var isLinkAction = false
    /// Set on a teammate row: `display` is its name, `hint` its `@handle`.
    public var teammate: Teammate?

    public var id: String {
      teammate.map { "teammate-\($0.id)" } ?? "\(isLinkAction)-\(hint ?? "")/\(display)"
    }

    public init(
      display: String, hint: String? = nil, isDirectory: Bool, isLinkAction: Bool = false, teammate: Teammate? = nil
    ) {
      self.display = display
      self.hint = hint
      self.isDirectory = isDirectory
      self.isLinkAction = isLinkAction
      self.teammate = teammate
    }

    /// Where the Files section starts after teammates; nil for the first row of a list.
    public static func sectionTitle(at index: Int, in items: [Item]) -> String? {
      guard index > 0, items[index].teammate == nil, items[index - 1].teammate != nil else { return nil }
      return "Files"
    }
  }

  public static func detect(in text: String, caret: Int) -> Context? {
    let utf16 = Array(text.utf16)
    let caret = min(max(caret, 0), utf16.count)
    guard let at = utf16[..<caret].lastIndex(of: UInt16(UInt8(ascii: "@"))) else { return nil }
    if at > 0, !isWhitespace(utf16[at - 1]) { return nil }
    let query = String(decoding: utf16[(at + 1)..<caret], as: UTF16.self)
    guard !query.contains(where: \.isWhitespace) else { return nil }
    return Context(query: query, start: at)
  }

  /// A query naming a path browses the tree; anything else searches the flat file list.
  public static func isBrowsing(_ query: String) -> Bool {
    query.contains("/") || query.hasPrefix("~") || query.hasPrefix(".")
  }

  /// `src/comp` → (`src/`, `comp`); `~Work` → (`~/`, `work`).
  public static func splitBrowse(_ query: String) -> (directory: String, filter: String) {
    guard let slash = query.lastIndex(of: "/") else {
      if query == "~" || query == "." { return (query, "") }
      if query.hasPrefix("~") { return ("~/", String(query.dropFirst()).lowercased()) }
      return ("./", String(query.dropFirst()).lowercased())
    }
    return (
      String(query[...slash]), String(query[query.index(after: slash)...]).lowercased()
    )
  }

  /// Every ancestor directory of the listed files, sorted.
  public static func directories(of files: [String]) -> [String] {
    var dirs = Set<String>()
    for file in files {
      var path = Substring(file)
      while let slash = path.lastIndex(of: "/") {
        path = path[..<slash]
        if !dirs.insert(String(path)).inserted { break }
      }
    }
    return dirs.sorted()
  }

  /// Teammates matching `query` by handle or name, best first, at most four.
  public static func teammates(_ all: [Teammate], query: String) -> [Item] {
    let needle = query.lowercased()
    var ranked: [(offset: Int, teammate: Teammate, score: Int)] = []
    for (offset, teammate) in all.enumerated() {
      let best = max(score(teammate.handle, needle), score(teammate.name, needle))
      if needle.isEmpty || best > 0 { ranked.append((offset, teammate, best)) }
    }
    ranked.sort { $0.score != $1.score ? $0.score > $1.score : $0.offset < $1.offset }
    return ranked.prefix(maxTeammates).map { entry in
      let paused = entry.teammate.paused ? " · Paused" : ""
      return Item(
        display: entry.teammate.name, hint: "@\(entry.teammate.handle)\(paused)", isDirectory: false,
        teammate: entry.teammate)
    }
  }

  public static func search(
    files: [String], directories: [String], teammates all: [Teammate] = [], query: String
  ) -> [Item] {
    let mates = teammates(all, query: query)
    let rest = search(files: files, directories: directories, query: query, limit: maxResults - mates.count)
    return mates + rest
  }

  static func search(files: [String], directories: [String], query: String, limit: Int) -> [Item] {
    let needle = query.lowercased()
    func ranked(_ paths: [String]) -> [String] {
      paths.filter { needle.isEmpty || $0.lowercased().contains(needle) }
        .enumerated()
        .sorted {
          let (a, b) = (score(basename($0.element), needle), score(basename($1.element), needle))
          return a != b ? a > b : $0.offset < $1.offset
        }
        .map(\.element)
    }
    let dirs = ranked(directories).prefix(min(maxDirectories, limit)).map {
      Item(display: basename($0), hint: dirname($0), isDirectory: true)
    }
    let files = ranked(files).prefix(max(0, limit - dirs.count)).map {
      Item(display: basename($0), hint: dirname($0), isDirectory: false)
    }
    return dirs + files
  }

  public static func browse(
    directory: String, entries: [(name: String, isDirectory: Bool)], filter: String
  ) -> [Item] {
    let link = Item(display: trimSlashes(directory), isDirectory: true, isLinkAction: true)
    let items = entries.map { Item(display: $0.name, isDirectory: $0.isDirectory) }
    guard !filter.isEmpty else { return [link] + items }
    let matched = items.filter { $0.display.lowercased().contains(filter) }
      .enumerated()
      .sorted {
        let (a, b) = (score($0.element.display, filter), score($1.element.display, filter))
        return a != b ? a > b : $0.offset < $1.offset
      }
      .map(\.element)
    return [link] + matched
  }

  /// The full path an item stands for, or `@`'s target for a teammate.
  public static func path(of item: Item, in context: Context) -> String {
    if let teammate = item.teammate { return teammate.handle }
    if isBrowsing(context.query) {
      let directory = splitBrowse(context.query).directory
      return item.isLinkAction ? trimSlashes(directory) : directory + item.display
    }
    guard let hint = item.hint, !hint.isEmpty else { return item.display }
    return "\(hint)/\(item.display)"
  }

  /// Picking an item rewrites the token. A directory drills in (`@path/`, picker
  /// stays open); anything else inserts `@path ` and closes it. A file whose
  /// path would read as a teammate's handle goes in as `@./path`.
  public static func apply(
    _ item: Item, in context: Context, to text: String, teammates: [Teammate] = []
  ) -> (text: String, caret: Int) {
    let utf16 = Array(text.utf16)
    let tokenEnd = min(context.start + 1 + context.query.utf16.count, utf16.count)
    let before = String(decoding: utf16[..<context.start], as: UTF16.self)
    let after = String(decoding: utf16[tokenEnd...], as: UTF16.self)
    var fullPath = path(of: item, in: context)
    if item.teammate == nil, teammates.contains(where: { $0.handle == fullPath }) {
      fullPath = "./" + fullPath
    }
    let insertion =
      item.isDirectory && !item.isLinkAction ? "@\(fullPath)/" : "@\(fullPath) "
    return (before + insertion + after, before.utf16.count + insertion.utf16.count)
  }

  /// Dropped non-image files become mentions, spaces escaped, with a leading
  /// space when glued to a word.
  public static func insertingFileMentions(
    _ paths: [String], into text: String, caret: Int
  ) -> (text: String, caret: Int) {
    let utf16 = Array(text.utf16)
    let caret = min(max(caret, 0), utf16.count)
    let before = String(decoding: utf16[..<caret], as: UTF16.self)
    let after = String(decoding: utf16[caret...], as: UTF16.self)
    let needsSpace = !before.isEmpty && !(before.last?.isWhitespace ?? false)
    let mentions = paths.map { "@" + $0.replacingOccurrences(of: " ", with: "\\ ") }
      .joined(separator: " ")
    let insertion = (needsSpace ? " " : "") + mentions + " "
    return (before + insertion + after, before.utf16.count + insertion.utf16.count)
  }

  public static func header(for context: Context, items: [Item] = []) -> String {
    if isBrowsing(context.query) { return splitBrowse(context.query).directory }
    return items.first?.teammate != nil ? "Teammates" : "Files"
  }

  static func score(_ candidate: String, _ query: String) -> Int {
    guard !query.isEmpty else { return 0 }
    let lower = candidate.lowercased()
    if lower == query { return 3 }
    if lower.hasPrefix(query) { return 2 }
    return lower.contains(query) ? 1 : 0
  }

  static func basename(_ path: String) -> String {
    path.lastIndex(of: "/").map { String(path[path.index(after: $0)...]) } ?? path
  }

  static func dirname(_ path: String) -> String {
    path.lastIndex(of: "/").map { String(path[..<$0]) } ?? ""
  }

  private static func trimSlashes(_ path: String) -> String {
    var trimmed = Substring(path)
    while trimmed.hasSuffix("/") { trimmed = trimmed.dropLast() }
    return trimmed.isEmpty ? "/" : String(trimmed)
  }

  private static func isWhitespace(_ unit: UInt16) -> Bool {
    unit == 0x20 || unit == 0x09 || unit == 0x0A || unit == 0x0D
  }
}
