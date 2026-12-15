import ArgusCore
import SwiftUI

/// Proposed → Kept → Merged as one bar with counts, then the newest dismissals
/// with their reasons, muted, and Show All when there are more.
public struct TrackRecordFunnelView: View {
  @Environment(\.theme) private var theme
  let funnel: TrackRecordFunnel
  let showAll: (() -> Void)?

  public init(_ funnel: TrackRecordFunnel, showAll: (() -> Void)? = nil) {
    self.funnel = funnel
    self.showAll = showAll
  }

  public var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      bar
      HStack(spacing: 16) {
        count(funnel.proposed, "Proposed", theme.accentSoft)
        count(funnel.kept, "Kept", theme.accent)
        count(funnel.merged, "Merged", theme.success)
      }
      if !funnel.dismissals.isEmpty {
        VStack(alignment: .leading, spacing: 4) {
          ForEach(Array(funnel.dismissals.enumerated()), id: \.offset) { _, dismissal in
            (Text(dismissal.title).foregroundStyle(theme.textSecondary)
              + Text(" · \(dismissal.reason)").foregroundStyle(theme.textMuted))
              .font(.scaled(.caption))
              .lineLimit(1)
          }
          if funnel.moreDismissals > 0, let showAll {
            Button("Show All", action: showAll)
              .buttonStyle(.argusPlain)
              .font(.scaled(.caption).weight(.medium))
              .foregroundStyle(theme.accent)
          }
        }
      }
    }
  }

  /// Each stage drawn over the one before, as a share of what was proposed.
  private var bar: some View {
    GeometryReader { proxy in
      let width = proxy.size.width
      let total = Double(max(funnel.proposed, 1))
      ZStack(alignment: .leading) {
        Capsule().fill(theme.accentSoft)
        Capsule().fill(theme.accent).frame(width: width * Double(funnel.kept) / total)
        Capsule().fill(theme.success).frame(width: width * Double(funnel.merged) / total)
      }
    }
    .frame(height: 8)
    .accessibilityHidden(true)
  }

  private func count(_ value: Int, _ label: String, _ color: Color) -> some View {
    HStack(spacing: 6) {
      Circle().fill(color).frame(width: 8, height: 8)
      Text("\(value)").font(.scaled(.body).weight(.semibold)).monospacedDigit().foregroundStyle(theme.text)
      Text(label).font(.scaled(.body)).foregroundStyle(theme.textSecondary)
    }
    .accessibilityElement(children: .combine)
  }
}
