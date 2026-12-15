import ArgusCore
import ArgusKit
import SwiftUI

/// The Overview's run strip: a bar per run, oldest left, coloured by outcome
/// and as tall as it took, with the summary line under it. Clicking a bar opens it.
public struct AutomationRunStrip: View {
  @Environment(\.theme) private var theme
  let runs: [RemoteAutomationRun]
  let now: Date
  let open: (String) -> Void

  public init(runs: [RemoteAutomationRun], now: Date = Date(), open: @escaping (String) -> Void) {
    self.runs = runs
    self.now = now
    self.open = open
  }

  public static let height: CGFloat = 40

  public var body: some View {
    let strip = RunStrip(runs: runs, now: now)
    let byId = Dictionary(runs.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .bottom, spacing: 3) {
        ForEach(strip.bars) { bar in
          Button { open(bar.id) } label: {
            RoundedRectangle(cornerRadius: 2)
              .fill(Self.color(bar.status, theme))
              .frame(maxWidth: 14, minHeight: 4)
              .frame(height: Self.height * bar.height)
              .frame(maxHeight: Self.height, alignment: .bottom)
              .contentShape(.rect)
          }
          .buttonStyle(.argusPlain)
          .help(byId[bar.id].map { Self.tooltip($0, now: now) } ?? "")
          .accessibilityLabel(byId[bar.id].map { Self.tooltip($0, now: now) } ?? bar.status.label)
        }
      }
      .frame(height: Self.height, alignment: .bottomLeading)
      .frame(maxWidth: .infinity, alignment: .leading)
      Text(strip.summary)
        .font(.scaled(.caption))
        .monospacedDigit()
        .foregroundStyle(theme.textSecondary)
    }
  }

  /// Skipped and cancelled runs stay quiet so failures stand out.
  public static func color(_ status: RemoteAutomationRunStatus, _ theme: Theme) -> Color {
    switch status {
    case .succeeded: theme.success
    case .failed: theme.error
    case .skipped: theme.textMuted.opacity(0.6)
    case .cancelled: theme.borderStrong
    case .running, .queued: theme.accent
    default: theme.textMuted
    }
  }

  /// "Dec 14, 9:00 AM · Succeeded · 3m 12s · $0.42".
  public static func tooltip(_ run: RemoteAutomationRun, now: Date = Date()) -> String {
    var parts = [AutomationText.timestamp(run.startedAt), run.status.label, Labels.runDuration(run, now: now)]
    if run.costUsd != nil { parts.append(Labels.runCost(run)) }
    return parts.joined(separator: " · ")
  }
}
