import ArgusCore
import SwiftUI

/// The Overview tab: merge box, description, then Comments with the composer above the
/// timeline; the sidebar beside it when wide, chips under the merge box when narrow,
/// or a Details section after the description on a phone. Wrap it in a ScrollView and
/// pass its proxy, so the cells and Activity can scroll to their entries.
public struct PullRequestOverviewView: View {
  public enum Layout: Sendable {
    /// Two columns, 900pt and up.
    case wide
    /// One column with the sidebar as chips.
    case narrow
    /// One column with the sidebar as a Details section after the description.
    case phone
  }

  @Environment(\.theme) private var theme
  let pr: PullRequestOverview
  /// Pinned when the screen opened, so a refresh doesn't move the New divider.
  let lastVisit: Date?
  let layout: Layout
  let actions: PullRequestOverviewActions
  let canComment: Bool
  let canReact: Bool
  let busy: Bool
  @Binding var draft: String
  let post: () -> Void
  let descriptionEditor: PullRequestDescriptionEditor?
  let proxy: ScrollViewProxy?
  let checksList: AnyView?
  let checksUnfolded: Bool
  let checksToggled: ((Bool) -> Void)?
  @State private var filter: PullRequestTimeline.Filter = .all

  public static let commentsAnchor = "pull-request-comments"

  public init(
    _ pr: PullRequestOverview, lastVisit: Date?, layout: Layout, actions: PullRequestOverviewActions,
    canComment: Bool, canReact: Bool, busy: Bool, draft: Binding<String>, post: @escaping () -> Void,
    descriptionEditor: PullRequestDescriptionEditor? = nil, proxy: ScrollViewProxy?,
    checksList: AnyView? = nil, checksUnfolded: Bool = false, checksToggled: ((Bool) -> Void)? = nil
  ) {
    self.checksList = checksList
    self.checksUnfolded = checksUnfolded
    self.checksToggled = checksToggled
    self.pr = pr
    self.lastVisit = lastVisit
    self.layout = layout
    self.actions = actions
    self.canComment = canComment
    self.canReact = canReact
    self.busy = busy
    _draft = draft
    self.post = post
    self.descriptionEditor = descriptionEditor
    self.proxy = proxy
  }

  public var body: some View {
    switch layout {
    case .wide:
      HStack(alignment: .top, spacing: 24) {
        main.frame(maxWidth: 760, alignment: .leading)
        PullRequestSidebar(pr, activity: activity, actions: actions, showNew: showNew)
          .frame(width: 260)
      }
      .frame(maxWidth: .infinity, alignment: .center)
    case .narrow, .phone:
      main.frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private var activity: String { PullRequestTimeline.activity(pr, lastVisit: lastVisit) }

  private var main: some View {
    VStack(alignment: .leading, spacing: 18) {
      PullRequestMergeBox(
        pr, busy: busy, compact: layout != .wide, act: canComment ? actions.verdict : nil,
        bypass: canComment ? actions.bypass : nil, openChecks: actions.openChecks,
        showReviews: { scroll(to: Self.commentsAnchor, filter: .all) },
        showComments: { scroll(to: Self.commentsAnchor, filter: pr.unresolvedThreads > 0 ? .unresolved : .all) },
        checksList: checksList, checksUnfolded: checksUnfolded, checksToggled: checksToggled)
      if layout == .narrow {
        PullRequestSidebarChips(pr, activity: activity, actions: actions, showNew: showNew)
      }
      PullRequestDescriptionCard(
        pr, canReact: canReact, react: { actions.react(pr.nodeId, $0, $1) }, editor: descriptionEditor)
      if layout == .phone {
        VStack(alignment: .leading, spacing: 6) {
          Text("Details").font(.scaled(size: 15, weight: .semibold)).foregroundStyle(theme.text)
          PullRequestSidebar(pr, activity: activity, actions: actions, showNew: showNew)
            .padding(.horizontal, 12)
            .panel()
        }
      }
      commentsHeader.id(Self.commentsAnchor)
      if canComment {
        PullRequestComposer(
          draft: $draft, busy: busy, closeTitle: PullRequestVerdict.closeTitle(gitLab: pr.isGitLab), post: post,
          close: pr.isOpen ? actions.close : nil)
      }
      PullRequestTimelineView(
        pr, timeline: PullRequestTimeline(pr, filter: filter, lastVisit: lastVisit), actions: actions,
        canReact: canReact)
    }
  }

  private var commentsHeader: some View {
    HStack(spacing: 10) {
      Text("Comments").font(.scaled(size: 15, weight: .semibold)).foregroundStyle(theme.text)
      Spacer(minLength: 8)
      Picker("Filter", selection: $filter) {
        ForEach(PullRequestTimeline.Filter.allCases) { Text($0.title).tag($0) }
      }
      .pickerStyle(.segmented)
      .labelsHidden()
      .fixedSize()
    }
  }

  private func showNew() {
    filter = .all
    scroll(to: PullRequestTimelineView.newAnchor)
  }

  private func scroll(to anchor: String, filter next: PullRequestTimeline.Filter? = nil) {
    if let next { filter = next }
    withAnimation(.snappy) { proxy?.scrollTo(anchor, anchor: .top) }
  }
}
