import ArgusCore
import ArgusKit
import SwiftUI

/// A pull request's checks grouped as GitHub's merge box groups them: failing, in progress, skipped,
/// passed, each a header that folds. The merge box caps its height; the Checks tab gives it the pane.
public struct PullRequestCheckList: View {
  @Environment(\.theme) private var theme
  let rows: [ArgusProtocol.CiCardRow]
  let required: Set<String>
  /// The row whose run is open beside the list.
  let selection: String?
  let now: Date
  let open: (ArgusProtocol.CiCardRow) -> Void
  /// Groups the user folded or unfolded; the rest keep their starting state.
  @State private var toggled: Set<PullRequestChecks.GroupKind> = []

  public init(
    rows: [ArgusProtocol.CiCardRow], required: Set<String>, selection: String? = nil, now: Date = Date(),
    open: @escaping (ArgusProtocol.CiCardRow) -> Void
  ) {
    self.rows = rows
    self.required = required
    self.selection = selection
    self.now = now
    self.open = open
  }

  public var body: some View {
    LazyVStack(alignment: .leading, spacing: 0) {
      ForEach(PullRequestChecks.groups(rows)) { group in
        header(group)
        if isOpen(group.kind) {
          ForEach(group.rows, id: \.id) { row in
            PullRequestCheckRow(
              row: row, required: required.contains(row.name), selected: row.id == selection, now: now,
              opens: PullRequestChecks.target(row) != nil
            ) { open(row) }
          }
        }
      }
    }
  }

  private func isOpen(_ kind: PullRequestChecks.GroupKind) -> Bool {
    kind.startsOpen != toggled.contains(kind)
  }

  private func header(_ group: PullRequestChecks.Group) -> some View {
    Button {
      if toggled.contains(group.kind) { toggled.remove(group.kind) } else { toggled.insert(group.kind) }
    } label: {
      HStack(spacing: 4) {
        Text(group.label).font(.scaled(size: 12, weight: .semibold)).foregroundStyle(theme.textSecondary)
        Image(systemName: isOpen(group.kind) ? "chevron.down" : "chevron.right")
          .font(.scaled(size: 9, weight: .semibold))
          .foregroundStyle(theme.textMuted)
        Spacer(minLength: 0)
      }
      .padding(.horizontal, 14)
      .padding(.top, 10)
      .padding(.bottom, 4)
      .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel("\(group.label), \(isOpen(group.kind) ? "open" : "folded")")
  }
}

/// One check: status, `Workflow / Job (event)`, its time or description muted, and Required.
struct PullRequestCheckRow: View {
  @Environment(\.theme) private var theme
  let row: ArgusProtocol.CiCardRow
  let required: Bool
  let selected: Bool
  let now: Date
  let opens: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 8) {
        CiStatusIcon(row.status, size: 13)
        #if os(iOS)
          // A phone's width holds the name or the time, so the time goes under it.
          VStack(alignment: .leading, spacing: 1) {
            Text(PullRequestChecks.title(row)).foregroundStyle(theme.text).lineLimit(2)
            Text(PullRequestChecks.detail(row, now: now)).foregroundStyle(theme.textMuted).italic().lineLimit(1)
          }
          .font(.scaled(size: 12))
        #else
          (Text(PullRequestChecks.title(row)).foregroundStyle(theme.text)
            + Text("  " + PullRequestChecks.detail(row, now: now)).foregroundStyle(theme.textMuted).italic())
            .font(.scaled(size: 12))
            .lineLimit(1)
            .truncationMode(.tail)
        #endif
        Spacer(minLength: 8)
        if required { Badge(label: "Required") }
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 6)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(selected ? theme.accent.opacity(0.12) : .clear)
      .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .clickable(opens)
    .disabled(!opens)
    .accessibilityLabel("\(PullRequestChecks.title(row)), \(row.status.title)\(required ? ", required" : "")")
  }
}

/// The live checks of a pull request: the host's `actions.checks_card` read, again every 10 seconds while a
/// check is going and the list is on screen; the pull request's own checks until it lands.
public struct PullRequestLiveChecks<Content: View>: View {
  @Environment(HostStore.self) private var host
  let repo: String
  let number: Int
  let checks: [ArgusProtocol.PullRequestCheck]
  let content: (_ rows: [ArgusProtocol.CiCardRow], _ card: ArgusProtocol.CiChecksCard?, _ now: Date) -> Content
  @State private var feed: CiCardFeed<ArgusProtocol.CiChecksCard>

  public init(
    repo: String, number: Int, checks: [ArgusProtocol.PullRequestCheck],
    @ViewBuilder content: @escaping (
      _ rows: [ArgusProtocol.CiCardRow], _ card: ArgusProtocol.CiChecksCard?, _ now: Date
    ) -> Content
  ) {
    self.repo = repo
    self.number = number
    self.checks = checks
    self.content = content
    _feed = State(initialValue: CiCardFeed(key: HostStore.ciChecksCardKey(repo: repo, number: number, sessionId: nil)))
  }

  public var body: some View {
    // Coarse: the rows say "7 minutes ago", and each read redraws them anyway.
    TimelineView(.periodic(from: .now, by: 30)) { context in
      content(PullRequestChecks.rows(live: feed.card, fallback: checks), feed.card, context.date)
    }
    .followingWhileVisible { [host, repo, number] in
      await feed.follow(
        read: { try await host.ciChecksCard(repo: repo, number: number, sessionId: nil, source: .pullRequest) },
        isActive: CiCards.isActive, isThrottled: { $0.unavailable == .rateLimited })
    }
  }
}
