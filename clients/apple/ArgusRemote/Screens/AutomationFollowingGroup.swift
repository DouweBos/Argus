import ArgusUI
import SwiftUI

/// A saved signal trigger's Following list, below its events: one row per
/// followed item, derived ones under theirs, the ended ones in their own group.
/// A device without control only reads it.
struct AutomationFollowingGroup: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Environment(TeammatesStore.self) private var teammates
  @Environment(Router.self) private var router
  @Environment(\.stackPush) private var stackPush
  @Environment(\.openURL) private var openURL
  let automationId: String
  let follows: [RemoteSignalFollow]
  /// The automation as the host holds it after a change.
  let changed: (RemoteAutomationDetail) -> Void

  @State private var adding = false
  @State private var link = ""
  @State private var busy = false

  private var handle: String? {
    store.automations.first { $0.id == automationId }?.teammateId.flatMap { teammates.teammate($0)?.handle }
  }

  var body: some View {
    let groups = SignalFollowList.groups(follows)
    SettingsGroup("Following", footer: "It fires on what happens in these, whatever its projects and labels.") {
      if adding { addRow }
      if groups.isEmpty, !adding { MutedText(SignalFollowList.emptyMessage(handle: handle)) }
      ForEach(groups.active) { row($0) }
    } accessory: {
      if host.hasControl, !adding {
        SettingsHeaderButton("Add", systemImage: Icon.plus) { adding = true }
      }
    }
    if !groups.ended.isEmpty {
      SettingsGroup("Ended") {
        ForEach(groups.ended) { row($0) }
      }
    }
  }

  private func row(_ row: SignalFollowRow) -> some View {
    HStack(spacing: 8) {
      SignalFollowRowLabel(row: row)
      if host.hasControl {
        SignalFollowMenu(
          row: row, open: { open(row.follow) },
          extend: { endsAt in
            run { await store.followExtend(automationId: automationId, followId: row.id, endsAt: endsAt) }
          },
          catchUp: catchUp(row),
          stop: { run { await store.followRemove(automationId: automationId, followId: row.id) } }
        )
        .disabled(busy)
      }
    }
  }

  /// Starts a look back on the row and opens the run it started.
  private func catchUp(_ row: SignalFollowRow) -> (() -> Void)? {
    guard SignalFollowList.offersCatchUp(row, control: host.hasControl) else { return nil }
    return {
      busy = true
      Task {
        if let run = await store.followCatchUp(automationId: automationId, followIds: [row.id]) {
          (stackPush ?? router.push)(.run(id: run.id, label: run.automationName))
        }
        busy = false
      }
    }
  }

  private var addRow: some View {
    VStack(alignment: .leading, spacing: 10) {
      ThemedTextField(placeholder: SignalFollowList.addPlaceholder, text: $link, input: .code, onSubmit: add)
      HStack(spacing: 8) {
        Btn(label: "Cancel", tone: .secondary, small: true, hugs: true) {
          adding = false
          link = ""
        }
        .disabled(busy)
        Btn(label: "Follow", small: true, hugs: true, busy: busy, action: add)
          .disabled(busy || link.trimmingCharacters(in: .whitespaces).isEmpty)
      }
    }
  }

  private func add() {
    let url = link
    guard !url.trimmingCharacters(in: .whitespaces).isEmpty else { return }
    run {
      let result = await store.followAdd(automationId: automationId, url: url)
      if result != nil {
        adding = false
        link = ""
      }
      return result
    }
  }

  private func run(_ action: @escaping @MainActor () async -> RemoteAutomationDetail?) {
    busy = true
    Task {
      if let detail = await action() { changed(detail) }
      busy = false
    }
  }

  /// In Argus when the phone has a screen for it (a pull request, a Linear issue), else the browser.
  private func open(_ follow: RemoteSignalFollow) {
    switch SignalFollowList.route(for: follow) {
    case .pullRequest(let repo, let number, let tab, _, _)?:
      (stackPush ?? router.push)(.pullRequest(repo: repo, number: number, label: "#\(number)", tab: tab))
    case .issues(_, let issue?, _)?:
      (stackPush ?? router.push)(.issue(ref: issue))
    default:
      if let url = URL(string: follow.url) { openURL(url) }
    }
  }
}
