import ArgusUI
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
        HStack(spacing: 10) {
          Text(commit.abbreviatedOid).font(.scaled(size: 11, design: .monospaced)).foregroundStyle(.secondary)
          VStack(alignment: .leading, spacing: 2) {
            Text(commit.message.components(separatedBy: "\n").first ?? "").lineLimit(1)
            Text("\(commit.author ?? "unknown") · \(PullRequestLabels.relative(commit.committedDate))")
              .font(.scaled(size: 11)).foregroundStyle(.secondary)
          }
          Spacer()
          if let rollup = commit.statusRollup { GitToneBadge(label: rollup.lowercased(), tone: tone(rollup)) }
        }
        .contextMenu {
          Button(PullRequestLabels.openOn(commit.url)) { open(commit.url) }
          Button("Copy SHA") { Clipboard.copy(commit.oid) }
        }
      }
      .navigatorList()
      .scrollContentBackground(.hidden)
    }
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

struct PullRequestChecks: View {
  @Environment(\.theme) private var theme
  let checks: [ArgusProtocol.PullRequestCheck]
  let open: (String) -> Void

  var body: some View {
    if checks.isEmpty {
      GitEmptyState(systemImage: "checkmark.seal", title: "No checks", subtitle: "No CI reported on this pull request.")
    } else {
      List(Array(checks.enumerated()), id: \.offset) { _, check in
        HStack(spacing: 10) {
          Circle().fill(PullRequestCheckTone(check).color(theme)).frame(width: 8, height: 8)
          VStack(alignment: .leading, spacing: 2) {
            Text(check.name).lineLimit(1)
            if let description = check.description, !description.isEmpty {
              Text(description).font(.scaled(size: 11)).foregroundStyle(.secondary).lineLimit(1)
            }
          }
          Spacer()
          Text((check.conclusion?.rawValue ?? check.status?.rawValue ?? "").replacingOccurrences(of: "_", with: " "))
            .font(.scaled(size: 11)).foregroundStyle(.secondary)
          if let url = check.detailsUrl {
            Button("Details") { open(url) }.buttonStyle(.accentLink).controlSize(.small)
          }
        }
      }
      .navigatorList()
      .scrollContentBackground(.hidden)
    }
  }
}
