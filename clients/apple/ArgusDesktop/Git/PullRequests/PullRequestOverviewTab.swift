import ArgusCore
import ArgusUI
import GroveKit
import SwiftUI

/// The Overview tab on the Mac: the shared Overview, two columns from 900pt, with its
/// writes confirmed here, each naming the code host.
struct PullRequestOverviewTab: View {
  @Environment(DesktopModel.self) private var desktop
  @Environment(HostStore.self) private var store
  let detail: ArgusProtocol.PullRequestDetail
  let model: PullRequestDetailModel
  let openChecks: () -> Void
  /// `true` for "Bypass rules and merge".
  let merge: (_ bypass: Bool) -> Void
  let close: () -> Void
  /// The gallery opens it with the description's editor open.
  var startsEditing = false
  /// The gallery opens it with the merge box's checks unfolded.
  var checksUnfolded = false
  @State private var draft = ""
  @State private var descriptionEdit = DescriptionEdit()
  @State private var confirmingComment = false
  @State private var confirming: Confirm?

  enum Confirm: Identifiable {
    case ready, reopen, deleteBranch
    var id: Self { self }
  }

  var body: some View {
    let pr = PullRequestOverview(detail)
    GeometryReader { geo in
      ScrollViewReader { proxy in
        ScrollView {
          PullRequestOverviewView(
            pr, lastVisit: model.lastVisit, layout: geo.size.width >= 900 ? .wide : .narrow,
            actions: actions(pr), canComment: true, canReact: true, busy: model.busy != nil, draft: $draft,
            post: { confirmingComment = true }, descriptionEditor: descriptionEditor(pr), proxy: proxy,
            checksList: AnyView(checksList), checksUnfolded: checksUnfolded,
            checksToggled: { MacTelemetry.capture(.pullRequestChecksUsed(action: $0 ? .unfold : .fold, surface: .mergeBox)) })
          .padding(16)
          .frame(maxWidth: .infinity)
        }
      }
    }
    .confirmationDialog(
      "Post this comment on \(PullRequestLabels.host(detail.url))?", isPresented: $confirmingComment
    ) {
      Button("Comment") { post() }
    } message: {
      Text(verbatim: "It's posted as you, on \(detail.repoNameWithOwner) \(ref).")
    }
    .confirmationDialog(
      "Save the description on \(hostName)?", isPresented: $descriptionEdit.confirming
    ) {
      Button("Save") { saveDescription() }
    } message: {
      Text(verbatim: "It replaces the description of \(detail.repoNameWithOwner) \(ref), as you.")
    }
    .onAppear { if startsEditing { beginEditing() } }
    .confirmationDialog(
      confirming.map(title) ?? "", isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }),
      presenting: confirming
    ) { action in
      Button(button(action), role: action == .deleteBranch ? .destructive : nil) { perform(action) }
    } message: { action in
      Text(message(action))
    }
  }

  /// Every check on the head commit, grouped, live while one is going.
  private var checksList: some View {
    PullRequestLiveChecks(repo: model.repo, number: model.number, checks: detail.checks) { rows, card, now in
      PullRequestCheckList(rows: rows, required: PullRequestChecks.requiredNames(detail.checks), now: now) { row in
        PullRequestCheckOpener(desktop: desktop, store: store, repo: model.repo, number: model.number)(
          row, card: card, surface: .mergeBox)
      }
    }
  }

  private var ref: String { PullRequestLabels.ref(number: Int(detail.number), url: detail.url) }
  private var hostName: String { PullRequestLabels.host(detail.url) }

  private func actions(_ pr: PullRequestOverview) -> PullRequestOverviewActions {
    PullRequestOverviewActions(
      react: { subject, content, reacted in
        Task { await model.react(subjectId: subject, content: content, reacted: reacted) }
      },
      open: { model.openOnGitHub($0) },
      openPullRequest: { desktop.navigate(.pullRequest(repo: $0.repo, number: $0.number)) },
      openIssue: { issue in
        let link = issue.argusURL.flatMap(EntityLink.init(string:))
        if let link, link.externalURL == nil {
          desktop.open(path: link.path)
        } else {
          model.openOnGitHub(issue.url)
        }
      },
      verdict: verdict,
      openChecks: openChecks,
      quote: { body in
        let quoted = body.split(separator: "\n", omittingEmptySubsequences: false).map { "> \($0)" }
          .joined(separator: "\n")
        draft = draft.isEmpty ? "\(quoted)\n\n" : "\(draft)\n\n\(quoted)\n\n"
      },
      checkOutBranch: pr.repoRoot == nil || !pr.isOpen ? nil : { openSession { await model.sessionOnHead() } },
      markReady: pr.isOpen && pr.isDraft ? { confirming = .ready } : nil,
      close: pr.isOpen ? close : nil,
      bypass: { merge(true) })
  }

  private func verdict(_ action: PullRequestVerdict.Action) {
    switch action {
    case .resolveInSession: openSession { await model.resolveConflicts() }
    case .viewChecks: openChecks()
    case .readyForReview: confirming = .ready
    case .merge: merge(false)
    case .deleteBranch: confirming = .deleteBranch
    case .reopen: confirming = .reopen
    }
  }

  private func openSession(_ start: @escaping () async -> String?) {
    Task {
      guard let id = await start() else { return }
      desktop.navigate(.session(id: id, agentId: nil))
    }
  }

  private func descriptionEditor(_ pr: PullRequestOverview) -> PullRequestDescriptionEditor? {
    guard pr.offersEdit(control: true) else { return nil }
    return PullRequestDescriptionEditor(
      draft: $descriptionEdit.draft, isEditing: descriptionEdit.editing, saving: descriptionEdit.saving,
      error: descriptionEdit.error, begin: beginEditing, save: { descriptionEdit.confirming = true },
      cancel: { descriptionEdit = DescriptionEdit() })
  }

  private func beginEditing() {
    descriptionEdit = DescriptionEdit(editing: true, draft: detail.body)
  }

  private func saveDescription() {
    descriptionEdit.saving = true
    descriptionEdit.error = nil
    Task {
      if let error = await model.editDescription(descriptionEdit.draft) {
        descriptionEdit.error = error
        descriptionEdit.saving = false
      } else {
        descriptionEdit = DescriptionEdit()
      }
    }
  }

  private func post() {
    let body = draft.trimmingCharacters(in: .whitespacesAndNewlines)
    Task { if await model.comment(body) { draft = "" } }
  }

  private func title(_ action: Confirm) -> String {
    switch action {
    case .ready: "Mark \(ref) ready for review?"
    case .reopen: "Reopen \(ref)?"
    case .deleteBranch: "Delete \(detail.headRefName)?"
    }
  }

  private func button(_ action: Confirm) -> String {
    switch action {
    case .ready: "Ready for Review"
    case .reopen: "Reopen"
    case .deleteBranch: "Delete Branch"
    }
  }

  private func message(_ action: Confirm) -> String {
    switch action {
    case .ready: "Reviewers are notified on \(hostName)."
    case .reopen: "It opens again on \(hostName)."
    case .deleteBranch: "The branch is deleted on \(hostName). It can be restored there."
    }
  }

  private func perform(_ action: Confirm) {
    Task {
      switch action {
      case .ready: await model.markReady()
      case .reopen: await model.reopen()
      case .deleteBranch: await model.deleteBranch()
      }
    }
  }
}

/// The description's editor on the Mac: open, its draft, a save under way or failed.
private struct DescriptionEdit {
  var editing = false
  var draft = ""
  var saving = false
  var error: String?
  var confirming = false
}
