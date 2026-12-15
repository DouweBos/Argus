import Foundation

/// A shell command that waits on CI, as an agent runs it: what its card shows. As client-core's `watchedCi`.
public enum WatchedCi: Hashable, Sendable {
  case run(repo: String?, runId: Int)
  /// `number` nil: the session branch's pull request.
  case checks(repo: String?, number: Int?)

  /// `gh run watch <id>` or `gh pr checks [<n>] --watch`, with `-R owner/repo` or the session's
  /// repository; nil for any other command or a `gh run watch` with no id.
  public init?(command: String) {
    let trimmed = command.trimmingCharacters(in: .whitespacesAndNewlines)
    let first = trimmed.split(separator: /\s*(?:&&|\|\||;|\|)\s*/, maxSplits: 1, omittingEmptySubsequences: false)
      .first.map(String.init) ?? ""
    let words = first.matches(of: /"[^"]*"|'[^']*'|\S+/).map { match -> String in
      var word = String(match.output)
      if let head = word.first, head == "\"" || head == "'" { word.removeFirst() }
      if let tail = word.last, tail == "\"" || tail == "'" { word.removeLast() }
      return word
    }
    guard words.first == "gh" else { return nil }
    var repo: String?
    var watch = false
    var rest: [String] = []
    var index = 1
    while index < words.count {
      let word = words[index]
      if word == "-R" || word == "--repo" {
        index += 1
        repo = index < words.count ? words[index] : nil
      } else if word.hasPrefix("--repo=") {
        repo = String(word.dropFirst(7))
      } else if word == "--watch" {
        watch = true
      } else if word.hasPrefix("-") {
        // `--interval 10`, `-i 10`: skip the flag's value too.
        if word == "--interval" || word == "-i", index + 1 < words.count, Self.isNumber(words[index + 1]) {
          index += 1
        }
      } else {
        rest.append(word)
      }
      index += 1
    }
    if let repo, repo.wholeMatch(of: /[\w.-]+\/[\w.-]+/) == nil { return nil }
    let group = rest.first
    let verb = rest.count > 1 ? rest[1] : nil
    let target = rest.count > 2 ? rest[2] : nil
    if group == "run", verb == "watch", let target, Self.isNumber(target), let id = Int(target) {
      self = .run(repo: repo, runId: id)
    } else if group == "pr", verb == "checks", watch {
      guard let target else {
        self = .checks(repo: repo, number: nil)
        return
      }
      guard Self.isNumber(target), let number = Int(target) else { return nil }
      self = .checks(repo: repo, number: number)
    } else {
      return nil
    }
  }

  /// A shell tool call's command, when it watches CI.
  public init?(call: RemoteToolCall) {
    guard call.name == "Bash", let command = call.input["command"]?.stringValue else { return nil }
    self.init(command: command)
  }

  private static func isNumber(_ word: String) -> Bool { word.wholeMatch(of: /[0-9]+/) != nil }
}
