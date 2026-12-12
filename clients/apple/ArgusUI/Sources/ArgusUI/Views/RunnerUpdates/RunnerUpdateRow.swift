import ArgusKit
import SwiftUI

/// One runner in the updates card: its versions and Update, then how the update is going.
struct RunnerUpdateRow: View {
  @Environment(\.theme) private var theme
  let update: ArgusProtocol.RunnerUpdate
  let canControl: Bool
  let onUpdate: () -> Void
  let onDismiss: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 8) {
        RunnerMarkBadge(icon: update.icon, size: 22)
        Text(update.displayName)
          .font(.scaled(size: 13, weight: .medium))
          .foregroundStyle(theme.text)
          .lineLimit(1)
        Spacer(minLength: 4)
        if canControl, update.status != .updating {
          RunnerUpdateDismissButton(label: "Dismiss \(update.displayName)", action: onDismiss)
        }
      }
      // Too narrow for both, as in the Mac's sidebar: the button goes under the versions.
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 8) {
          versions.fixedSize()
          Spacer(minLength: 4)
          if canControl { action }
        }
        VStack(alignment: .leading, spacing: 6) {
          versions
          if canControl { action }
        }
      }
      detail
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 10)
  }

  @ViewBuilder private var versions: some View {
    if update.status == .updated {
      // HStacks, not Labels: a List row gives a Label's icon a wide column of its own.
      HStack(spacing: 6) {
        Image(systemName: "checkmark.circle.fill")
        Text("Updated to \(Self.version(update.latestVersion))")
      }
        .font(.scaled(size: 12, weight: .medium))
        .foregroundStyle(theme.success)
        .lineLimit(1)
    } else {
      HStack(spacing: 4) {
        Text(Self.version(update.installedVersion)).foregroundStyle(theme.textMuted)
        Image(systemName: "arrow.right").font(.scaled(size: 9, weight: .semibold)).foregroundStyle(theme.textMuted)
        Text(Self.version(update.latestVersion)).fontWeight(.semibold).foregroundStyle(theme.text)
      }
      .font(.scaled(size: 12).monospacedDigit())
      .lineLimit(1)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("\(update.installedVersion) to \(update.latestVersion)")
    }
  }

  @ViewBuilder private var action: some View {
    switch update.status {
    case .available:
      Btn(label: "Update", tone: .secondary, small: true, hugs: true, action: onUpdate).fixedSize()
    case .failed:
      Btn(label: "Try again", tone: .secondary, small: true, hugs: true, action: onUpdate).fixedSize()
    case .updating:
      // Inert rather than disabled: a disabled Btn fades to 40%, too faint to read.
      Btn(label: "Updating", tone: .secondary, small: true, hugs: true, busy: true) {}
        .fixedSize()
        .allowsHitTesting(false)
        .accessibilityAddTraits(.isStaticText)
    default:
      EmptyView()
    }
  }

  @ViewBuilder private var detail: some View {
    switch update.status {
    case .updating:
      VStack(alignment: .leading, spacing: 5) {
        UsageBar(fraction: progress, tone: .accent)
          .animation(.easeInOut(duration: 0.3), value: progress)
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          Text(update.stepLabel ?? "Updating")
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 4)
          if let startedAt = update.startedAt {
            TimelineView(.periodic(from: .now, by: 1)) { context in
              Text(Self.elapsed(since: startedAt, now: context.date)).monospacedDigit()
            }
          }
        }
        .font(.scaled(size: 11))
        .foregroundStyle(theme.textMuted)
      }
    case .failed:
      Text(update.error ?? "The update didn't finish.")
        .font(.scaled(size: 11))
        .foregroundStyle(theme.error)
        .lineLimit(3)
        .fixedSize(horizontal: false, vertical: true)
        .textSelection(.enabled)
    case .available where update.runningAgents > 0:
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Image(systemName: Icon.warning)
        Text(runningWarning).lineLimit(2)
      }
        .font(.scaled(size: 11))
        .foregroundStyle(theme.warning)
        // Capped: the window's minimum size measures this at almost no width.
        .fixedSize(horizontal: false, vertical: true)
    default:
      EmptyView()
    }
  }

  private var runningWarning: String {
    let agents = update.runningAgents == 1 ? "1 running agent keeps" : "\(update.runningAgents) running agents keep"
    return "\(agents) \(Self.version(update.installedVersion)) until restarted."
  }

  /// Partway through the current step, so the bar never reads as done before it is.
  private var progress: Double {
    let count = Double(max(update.stepCount, 1))
    return min(max((Double(update.stepIndex) + 0.5) / count, 0.05), 1)
  }

  static func version(_ raw: String) -> String {
    raw.first?.isNumber == true ? "v\(raw)" : raw
  }

  static func elapsed(since startedAtMs: Double, now: Date) -> String {
    let seconds = max(Int(now.timeIntervalSince1970 - startedAtMs / 1000), 0)
    if seconds < 60 { return "\(seconds)s so far" }
    return "\(seconds / 60)m \(seconds % 60)s so far"
  }
}
