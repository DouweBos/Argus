import ArgusUI
import GroveKit
import GroveUIKit
import SwiftUI

/// Green, red, running or neither — as the phone's `RemotePullRequestCheck.tone`.
func PullRequestCheckTone(_ check: ArgusProtocol.PullRequestCheck) -> Tone {
  switch check.conclusion?.rawValue {
  case "success", "neutral", "skipped": .success
  case "failure", "timed_out", "startup_failure", "action_required": .danger
  case "cancelled", "stale": .muted
  default: check.status == .completed ? .muted : .warning
  }
}

struct PullRequestCommits: View {
  let commits: [ArgusProtocol.PullRequestCommit]
  let open: (String) -> Void

  var body: some View {
    if commits.isEmpty {
      GitEmptyState(systemImage: "circle.dashed", title: "No commits")
    } else {
      List(commits, id: \.oid) { commit in
        GitCommitRow(commit: Self.info(commit), avatarURL: commit.authorAvatarUrl.flatMap(URL.init(string:))) {
          if let rollup = commit.statusRollup { GitToneBadge(label: rollup.lowercased(), tone: tone(rollup)) }
        }
        .alignmentGuide(.listRowSeparatorLeading) { $0[.leading] }
        .contextMenu {
          Button(PullRequestLabels.openOn(commit.url)) { open(commit.url) }
          Button("Copy SHA") { Clipboard.copy(commit.oid) }
        }
      }
      .navigatorList()
      .scrollContentBackground(.hidden)
      .argusGitUI()
    }
  }

  /// The forge's commit as Grove's; a pull request lists no parents, emails or signatures.
  static func info(_ commit: ArgusProtocol.PullRequestCommit) -> CommitInfo {
    let lines = commit.message.split(separator: "\n", maxSplits: 1, omittingEmptySubsequences: false)
    let body = lines.count > 1 ? lines[1].trimmingCharacters(in: .whitespacesAndNewlines) : ""
    let author = commit.author ?? "unknown"
    let date = PullRequestLabels.date(commit.committedDate) ?? .distantPast
    return CommitInfo(
      id: commit.oid, message: commit.message, summary: lines.first.map(String.init) ?? "",
      body: body.isEmpty ? nil : body, authorName: author, authorEmail: author, authorDate: date,
      committerName: author, committerEmail: author, committerDate: date, parentIDs: [], isSigned: false)
  }

  private func tone(_ rollup: String) -> Tone {
    switch rollup {
    case "SUCCESS": .success
    case "FAILURE", "ERROR": .danger
    case "PENDING", "EXPECTED": .warning
    default: .muted
    }
  }
}
