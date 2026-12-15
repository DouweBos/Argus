import ArgusCore
import ArgusKit
import SwiftUI

/// A run's status in a chat card's header: pulses while queued or running.
struct CiCardStatusIcon: View {
  @Environment(\.theme) private var theme
  let status: ArgusProtocol.CiStatus
  var size: CGFloat = 15

  var body: some View {
    Image(systemName: status.symbol)
      .font(.scaled(size: size, weight: .semibold))
      .foregroundStyle(status.tone.color(theme))
      .symbolEffect(.pulse, isActive: status.isActive)
      .frame(width: size + 4)
      .accessibilityLabel(status.title)
  }
}

/// One bar split into a segment per job, each in its state's colour; a queued job is an empty segment.
public struct CiProgressBar: View {
  @Environment(\.theme) private var theme
  let segments: [ArgusProtocol.CiStatus]

  public init(segments: [ArgusProtocol.CiStatus]) {
    self.segments = segments
  }

  public var body: some View {
    HStack(spacing: 2) {
      ForEach(Array(segments.enumerated()), id: \.offset) { _, status in
        Capsule().fill(color(status)).frame(maxWidth: .infinity)
      }
      if segments.isEmpty { Capsule().fill(theme.bgTertiary).frame(maxWidth: .infinity) }
    }
    .frame(height: 5)
    .accessibilityHidden(true)
  }

  private func color(_ status: ArgusProtocol.CiStatus) -> Color {
    switch status {
    case .queued: theme.bgTertiary
    case .inProgress: theme.warning
    case .success: theme.success
    case .failure: theme.error
    default: theme.textMuted.opacity(0.5)
    }
  }
}

/// A job or a check: its status, name, the step it's on or failed at (or a check's description), and its time.
public struct CiJobRowView: View {
  @Environment(\.theme) private var theme
  let row: ArgusProtocol.CiCardRow
  let now: Date

  public init(row: ArgusProtocol.CiCardRow, now: Date) {
    self.row = row
    self.now = now
  }

  private var detail: String? {
    CiCards.stepLabel(row) ?? row.description.flatMap { $0.isEmpty ? nil : $0 }
  }

  public var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 8) {
      CiStatusIcon(row.status, size: 12)
      VStack(alignment: .leading, spacing: 1) {
        Text(row.name)
          .font(.scaled(size: 13))
          .foregroundStyle(row.status == .skipped || row.status == .cancelled ? theme.textMuted : theme.text)
          .lineLimit(1)
          .truncationMode(.middle)
        if let detail {
          Text(detail)
            .font(.scaled(size: 12))
            .foregroundStyle(row.status == .failure ? theme.error : theme.textMuted)
            .lineLimit(1)
            .truncationMode(.tail)
        }
      }
      Spacer(minLength: 6)
      if let duration = CiCards.duration(row, now: now) {
        Text(duration)
          .font(.scaled(size: 12).monospacedDigit())
          .foregroundStyle(theme.textSecondary)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .contentShape(.rect)
    .accessibilityElement(children: .combine)
  }
}

/// Job rows, five before "N more jobs", which expands the rest in place; each row opens itself.
public struct CiJobRowList: View {
  let rows: [ArgusProtocol.CiCardRow]
  let now: Date
  var noun = "job"
  let open: (ArgusProtocol.CiCardRow) -> Void
  @State private var expanded = false

  public init(
    rows: [ArgusProtocol.CiCardRow], now: Date, noun: String = "job",
    open: @escaping (ArgusProtocol.CiCardRow) -> Void
  ) {
    self.rows = rows
    self.now = now
    self.noun = noun
    self.open = open
  }

  public var body: some View {
    let shown = CiCards.shown(rows, expanded: expanded)
    VStack(alignment: .leading, spacing: 6) {
      ForEach(shown.rows, id: \.id) { row in
        Button { open(row) } label: { CiJobRowView(row: row, now: now) }
          .buttonStyle(.argusPlain)
      }
      if shown.hidden > 0 {
        Button(CiCards.moreLabel(shown.hidden, noun: noun)) { expanded = true }
          .buttonStyle(.accentLink)
          .font(.scaled(size: 12, weight: .medium))
      }
    }
  }
}

/// A run's live card, drawn from what the host read: header, subtitle, progress while it runs, and its jobs.
public struct CiRunCardBody: View {
  @Environment(\.theme) private var theme
  let run: ArgusProtocol.CiRun
  let rows: [ArgusProtocol.CiCardRow]
  let now: Date
  /// Set when reads stopped landing: "Updated 3m ago" shows beside the time.
  let staleSince: Date?
  let open: (ArgusProtocol.CiCardRow) -> Void
  @State private var unfolded = false

  public init(
    run: ArgusProtocol.CiRun, rows: [ArgusProtocol.CiCardRow], now: Date, staleSince: Date? = nil,
    open: @escaping (ArgusProtocol.CiCardRow) -> Void
  ) {
    self.run = run
    self.rows = rows
    self.now = now
    self.staleSince = staleSince
    self.open = open
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      header
      VStack(alignment: .leading, spacing: 2) {
        Text(run.title)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.text)
          .lineLimit(1)
        Text(CiCards.subtitle(run))
          .font(.scaled(size: 12))
          .foregroundStyle(theme.textMuted)
          .lineLimit(1)
          .truncationMode(.middle)
      }
      if run.status.isActive { progress }
      jobs
    }
  }

  /// Stale, the clock stops where the last read landed.
  private var at: Date { staleSince ?? now }

  private var header: some View {
    HStack(spacing: 8) {
      CiCardStatusIcon(status: run.status)
      Text(verbatim: "\(run.workflowName) #\(Int(run.number))")
        .font(.scaled(size: 14, weight: .medium))
        .foregroundStyle(theme.text)
        .lineLimit(1)
      Spacer(minLength: 6)
      if let staleSince {
        Text(CiCards.updatedLabel(staleSince, now: now))
          .font(.scaled(size: 12))
          .foregroundStyle(theme.warning)
          .lineLimit(1)
      }
      if let elapsed = CiCards.elapsed(run, now: at) {
        Text(elapsed)
          .font(.scaled(size: 12).monospacedDigit())
          .foregroundStyle(theme.textSecondary)
          .lineLimit(1)
      }
    }
  }

  private var progress: some View {
    HStack(spacing: 10) {
      CiProgressBar(segments: CiCards.segments(rows))
      Text(rows.isEmpty ? "Waiting for a runner" : CiCards.progressLabel(rows))
        .font(.scaled(size: 12).monospacedDigit())
        .foregroundStyle(theme.textSecondary)
        .lineLimit(1)
        .fixedSize()
    }
  }

  @ViewBuilder
  private var jobs: some View {
    if CiCards.folds(run), !unfolded, !rows.isEmpty {
      Button {
        unfolded = true
      } label: {
        HStack(spacing: 4) {
          Text(CiCards.foldedLabel(rows, status: run.status))
          Image(systemName: Icon.chevronRight).font(.scaled(size: 9, weight: .semibold))
        }
        .font(.scaled(size: 12))
        .foregroundStyle(theme.textMuted)
        .contentShape(.rect)
      }
      .buttonStyle(.argusPlain)
    } else if !rows.isEmpty {
      CiJobRowList(rows: rows, now: at, open: open)
    }
  }
}

/// A card that can't show its run: the link's text, why, and Open on GitHub.
public struct CiCardUnavailableRow: View {
  @Environment(\.theme) private var theme
  let reason: ArgusProtocol.CiCardUnavailable
  let label: String
  var checks = false
  let openOnGitHub: (() -> Void)?

  public init(
    reason: ArgusProtocol.CiCardUnavailable, label: String, checks: Bool = false, openOnGitHub: (() -> Void)?
  ) {
    self.reason = reason
    self.label = label
    self.checks = checks
    self.openOnGitHub = openOnGitHub
  }

  public var body: some View {
    HStack(spacing: 6) {
      Image(systemName: EntityLink.Kind.ciRun.symbol)
      if !label.isEmpty {
        Text(label).lineLimit(1).truncationMode(.middle)
        Text("·")
      }
      Text(LocalizedStringKey(CiCards.unavailableText(reason, checks: checks))).lineLimit(1)
      Spacer(minLength: 6)
      if let openOnGitHub {
        Button("Open on GitHub", action: openOnGitHub)
          .buttonStyle(.accentLink)
          .fixedSize()
      }
    }
    .font(.scaled(size: 12))
    .foregroundStyle(reason == .noGh ? theme.textSecondary : theme.textMuted)
    .padding(.horizontal, 10)
    .padding(.vertical, 6)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.bgSecondary.opacity(0.5), in: RoundedRectangle(cornerRadius: theme.radiusSmall))
  }
}
