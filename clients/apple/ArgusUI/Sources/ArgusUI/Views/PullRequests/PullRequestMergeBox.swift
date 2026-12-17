import ArgusCore
import SwiftUI

/// One card answering "can this merge?": the verdict with its primary action, then the
/// Checks, Reviews and Comments cells. Checks unfolds its list in place when given one;
/// the others scroll to their entries.
public struct PullRequestMergeBox: View {
  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  /// Nil hides the primary action: no control, or the action isn't on offer here.
  let act: ((PullRequestVerdict.Action) -> Void)?
  /// Nil hides "Bypass rules and merge"; shown only when `offersBypass` agrees.
  let bypass: (() -> Void)?
  let busy: Bool
  let openChecks: () -> Void
  let showReviews: () -> Void
  let showComments: () -> Void
  /// Narrow: the three cells stack.
  var compact: Bool
  /// The grouped checks the Checks cell unfolds; nil: the cell calls `openChecks`.
  let checksList: AnyView?
  let checksToggled: ((_ unfolded: Bool) -> Void)?
  @State private var checksUnfolded: Bool

  public init(
    _ pr: PullRequestOverview, busy: Bool = false, compact: Bool = false,
    act: ((PullRequestVerdict.Action) -> Void)?, bypass: (() -> Void)? = nil, openChecks: @escaping () -> Void,
    showReviews: @escaping () -> Void, showComments: @escaping () -> Void,
    checksList: AnyView? = nil, checksUnfolded: Bool = false, checksToggled: ((Bool) -> Void)? = nil
  ) {
    self.checksList = checksList
    self.checksToggled = checksToggled
    _checksUnfolded = State(initialValue: checksUnfolded)
    self.pr = pr
    self.bypass = bypass
    self.busy = busy
    self.compact = compact
    self.act = act
    self.openChecks = openChecks
    self.showReviews = showReviews
    self.showComments = showComments
  }

  public var body: some View {
    let verdict = PullRequestVerdict(pr)
    VStack(spacing: 0) {
      verdictRow(verdict)
      Rectangle().fill(theme.border).frame(height: 0.5)
      cells
      if checksUnfolded, let checksList {
        Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
        // About eight rows, scrolling inside the card as on GitHub.
        ScrollView {
          checksList.padding(.bottom, 8)
        }
        .frame(maxHeight: Self.checksHeight)
        .fixedSize(horizontal: false, vertical: true)
      }
    }
    .panel()
  }

  /// Narrow, the action moves under the headline so neither wraps.
  private func verdictRow(_ verdict: PullRequestVerdict) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .center, spacing: 12) {
        Image(systemName: verdict.symbol)
          .font(.scaled(size: 15, weight: .semibold))
          .foregroundStyle(verdict.tone.tone.color(theme))
          .frame(width: 32, height: 32)
          .background(verdict.tone.tone.soft(theme), in: Circle())
        VStack(alignment: .leading, spacing: 2) {
          Text(verdict.headline).font(.scaled(size: 14, weight: .semibold))
          Text(verdict.reason).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        Spacer(minLength: 8)
        if !compact { action(verdict) }
      }
      if compact { action(verdict).padding(.leading, 44) }
    }
    .padding(14)
  }

  @ViewBuilder private func action(_ verdict: PullRequestVerdict) -> some View {
    HStack(spacing: 8) {
      if let bypass, !busy, pr.offersBypass(control: true) {
        Btn(label: "Bypass rules and merge", tone: .danger, small: true, hugs: true, action: bypass)
      }
      if let action = verdict.action, let act {
        if busy {
          ProgressView().controlSize(.small)
        } else {
          Button(PullRequestVerdict.title(action, gitLab: pr.isGitLab)) { act(action) }
            .buttonStyle(.accent)
            .fixedSize()
        }
      }
    }
  }

  @ViewBuilder private var cells: some View {
    let checks = ChecksSummary(pr.checks)
    let layout = compact ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
    layout {
      cell(
        title: "Checks", detail: checks.label, chevron: checksUnfolded && checksList != nil ? "chevron.down" : "chevron.right",
        action: toggleChecks
      ) {
        ProgressBar(value: checks.progress, tone: checks.failing > 0 ? .danger : checks.pending > 0 ? .warning : .success)
      }
      divider
      cell(title: "Reviews", detail: PullRequestCells.reviews(pr), action: showReviews) { EmptyView() }
      divider
      cell(title: "Comments", detail: PullRequestCells.comments(pr), action: showComments) { EmptyView() }
    }
    // The dividers take any height offered; a flexible editor below would stretch the cells.
    .fixedSize(horizontal: false, vertical: true)
  }

  @ViewBuilder private var divider: some View {
    if compact {
      Rectangle().fill(theme.borderSubtle).frame(height: 0.5)
    } else {
      Rectangle().fill(theme.borderSubtle).frame(width: 0.5)
    }
  }

  /// Two group headers and eight rows.
  static let checksHeight: CGFloat = 300

  private func toggleChecks() {
    guard checksList != nil else { return openChecks() }
    checksUnfolded.toggle()
    checksToggled?(checksUnfolded)
  }

  private func cell(
    title: String, detail: String, chevron: String = "chevron.right", action: @escaping () -> Void,
    @ViewBuilder accessory: () -> some View
  ) -> some View {
    Button(action: action) {
      VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 6) {
          Text(title).font(.scaled(size: 12, weight: .semibold))
          Text(detail).font(.scaled(size: 12)).foregroundStyle(theme.textSecondary).lineLimit(1)
          Spacer(minLength: 4)
          Image(systemName: chevron).font(.scaled(size: 10, weight: .semibold)).foregroundStyle(theme.textMuted)
        }
        accessory()
      }
      .padding(.horizontal, 14)
      .padding(.vertical, 10)
      .frame(maxWidth: .infinity, alignment: .leading)
      .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel("\(title): \(detail)")
  }
}

/// A thin capsule filled to `value`.
private struct ProgressBar: View {
  @Environment(\.theme) private var theme
  let value: Double
  let tone: Tone

  var body: some View {
    GeometryReader { proxy in
      ZStack(alignment: .leading) {
        Capsule().fill(theme.bgTertiary)
        Capsule().fill(tone.color(theme)).frame(width: proxy.size.width * max(0, min(1, value)))
      }
    }
    .frame(height: 4)
  }
}
