import ArgusCore
import ArgusUI
import SwiftUI

/// A saved signal trigger's Following list, below its events: one row per
/// followed item, derived ones under theirs, the ended ones in their own group.
struct SignalFollowingSection: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Environment(TeammatesStore.self) private var teammates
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
    Section {
      if adding { addRow }
      if groups.isEmpty, !adding {
        Text(SignalFollowList.emptyMessage(handle: handle)).foregroundStyle(.secondary)
      }
      ForEach(groups.active) { row($0) }
    } header: {
      HStack {
        Text("Following")
        Spacer()
        Button("Add", systemImage: "plus") { adding = true }
          .buttonStyle(.argusBorderless)
          .controlSize(.small)
          .disabled(adding)
          .help("Follow a Slack thread or channel, a pull request, or a Linear issue or project")
      }
    } footer: {
      Text("It fires on what happens in these, whatever its projects and labels.")
    }
    if !groups.ended.isEmpty {
      Section("Ended") {
        ForEach(groups.ended) { row($0) }
      }
    }
  }

  private func row(_ row: SignalFollowRow) -> some View {
    HStack(spacing: 8) {
      SignalFollowRowLabel(row: row)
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
    .contextMenu {
      SignalFollowMenuItems(
        row: row, open: { open(row.follow) },
        extend: { endsAt in
          run { await store.followExtend(automationId: automationId, followId: row.id, endsAt: endsAt) }
        },
        catchUp: catchUp(row),
        stop: { run { await store.followRemove(automationId: automationId, followId: row.id) } })
    }
  }

  /// Starts a look back on the row and opens the run it started.
  private func catchUp(_ row: SignalFollowRow) -> (() -> Void)? {
    guard SignalFollowList.offersCatchUp(row, control: host.hasControl) else { return nil }
    return {
      busy = true
      Task {
        if let run = await store.followCatchUp(automationId: automationId, followIds: [row.id]) {
          model.navigate(.automation(id: run.automationId, runId: run.id))
        }
        busy = false
      }
    }
  }

  private var addRow: some View {
    HStack(spacing: 8) {
      TextField("Link", text: $link, prompt: Text(SignalFollowList.addPlaceholder))
        .labelsHidden()
        .onSubmit(add)
      if busy { ProgressView().controlSize(.small) }
      Button("Cancel") {
        adding = false
        link = ""
      }
      .disabled(busy)
      Button("Follow", action: add)
        .keyboardShortcut(.defaultAction)
        .disabled(busy || link.trimmingCharacters(in: .whitespaces).isEmpty)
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

  /// In Argus when it has a screen for it (a pull request, a Linear issue), else the browser.
  private func open(_ follow: RemoteSignalFollow) {
    if let route = SignalFollowList.route(for: follow) {
      model.navigate(route)
    } else if let url = URL(string: follow.url) {
      openURL(url)
    }
  }
}
