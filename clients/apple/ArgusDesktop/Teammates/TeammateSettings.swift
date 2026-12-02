import ArgusCore
import ArgusUI
import SwiftUI

/// `/teammates/:id/{profile,soul,projects,autonomy,duties,memory}`: its settings
/// as a source list beside one page. One draft covers the first four, saved together.
struct TeammateSettings: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  let teammate: TeammatesStore.Teammate
  let page: TeammatePage

  @State private var draft: TeammateDraft?
  @State private var saved: TeammateDraft?
  @State private var saving = false
  @State private var confirmingDelete = false

  var body: some View {
    SourceListSplit {
      TeammateSourceList(teammate: teammate, page: page, draft: draft)
    } detail: {
      detail.id(page)
    }
    .toolbar {
      ToolbarItemGroup(placement: .primaryAction) {
        Menu {
          Button("Delete Teammate", role: .destructive) { confirmingDelete = true }
        } label: {
          Label("More", systemImage: "ellipsis.circle")
        }
        .clickable()
        .help("Delete this teammate")
        Button(saving ? "Saving" : draft == saved ? "Saved" : "Save Changes") { save() }
          .keyboardShortcut("s", modifiers: .command)
          .disabled(saving || draft == nil || draft == saved || !(draft?.canSave ?? false))
          .help("Save every page's changes (⌘S)")
      }
    }
    .confirmationDialog("Delete this teammate?", isPresented: $confirmingDelete) {
      Button("Delete and Keep Its Automations") { delete(keepDuties: true) }
      Button("Delete With Its Automations", role: .destructive) { delete(keepDuties: false) }
    } message: {
      Text("Its conversations and memory go with it. Kept automations stay paused, on their own.")
    }
    .task {
      if let detail = await store.loadDetail(id: teammate.id) {
        let loaded = TeammateDraft(detail.teammate, soul: detail.soul)
        draft = loaded
        saved = loaded
      }
      await store.loadMemories(teammateId: teammate.id)
    }
  }

  @ViewBuilder private var detail: some View {
    switch page {
    case .duties: TeammateDutiesView(teammateId: teammate.id)
    case .memory: TeammateMemoryView(teammateId: teammate.id)
    default:
      if let draft = Binding($draft) {
        Form {
          if let error = store.error { Section { Banner(text: error, tone: .danger) } }
          TeammateDraftPage(page: page, draft: draft)
        }
        .formStyle(.grouped)
        .toggleStyle(.argusSwitch)
      } else {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
  }

  /// Back to inheriting what was set; the wire's patch can't carry a null.
  private func cleared(_ draft: TeammateDraft) -> [ArgusProtocol.TeammateClearableField] {
    saved?.autonomy != nil && draft.autonomy == nil ? [.autonomy] : []
  }

  private func save() {
    guard let draft else { return }
    saving = true
    Task {
      var ok = await store.update(teammate.id, draft.patch, clear: cleared(draft))
      if ok, draft.soul != saved?.soul { ok = await store.saveSoul(teammate.id, soul: draft.soul) }
      saving = false
      if ok { saved = draft }
    }
  }

  private func delete(keepDuties: Bool) {
    Task {
      if await store.delete(teammate.id, keepDuties: keepDuties) { model.navigate(.teammates) }
    }
  }
}

/// Who it is up top, then a row per settings page with its current value.
private struct TeammateSourceList: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var host
  @Environment(TeammatesStore.self) private var store
  @Environment(\.theme) private var theme
  let teammate: TeammatesStore.Teammate
  let page: TeammatePage
  let draft: TeammateDraft?

  var body: some View {
    HStack(spacing: 10) {
      TeammateAvatar(
        name: draft?.name ?? teammate.name, color: draft?.color ?? teammate.color,
        avatar: draft?.avatar ?? teammate.avatar, size: 36)
      VStack(alignment: .leading, spacing: 1) {
        Text(draft?.name ?? teammate.name).font(.scaled(size: 14, weight: .semibold)).foregroundStyle(theme.text)
        Text("@\(draft?.handle ?? teammate.handle)").font(.scaled(size: 11)).foregroundStyle(theme.textSecondary)
      }
    }
    .padding(.horizontal, 8)
    .padding(.top, 4)
    .padding(.bottom, 6)
    ForEach(TeammatePage.settings, id: \.self) { item in
      SourceListRow(
        title: item.settingsTitle, systemImage: item.settingsIcon, summary: summary(item), selected: page == item,
        warning: item == .profile && !(draft?.canSave ?? true)
      ) { model.navigate(.teammate(id: teammate.id, page: item)) }
    }
  }

  private func summary(_ item: TeammatePage) -> String? {
    guard let draft else { return nil }
    switch item {
    case .profile: return draft.tagline.isEmpty ? "Name, handle and look" : draft.tagline
    case .soul: return AutomationSummary.firstLine(draft.soul) ?? "Empty"
    case .projects:
      return AutomationSummary.names(draft.repoRoots.map { root in
        host.projects.first { $0.repoRoot == root }?.name ?? URL(fileURLWithPath: root).lastPathComponent
      })
    case .autonomy:
      let overrides = draft.scopedProjectAutonomy.count
      let rung = draft.autonomy?.label ?? "Inherit"
      return overrides == 0 ? rung : "\(rung), \(overrides) per project"
    case .duties:
      let count = store.detailById[teammate.id]?.duties.count ?? 0
      return count == 0 ? "None" : count == 1 ? "1 duty" : "\(count) duties"
    case .memory: return store.memoriesById[teammate.id].map(AutomationSummary.memories)
    case .chat, .overview: return nil
    }
  }
}

extension TeammatePage {
  var settingsTitle: String {
    switch self {
    case .chat: "Conversation"
    case .overview: "Settings"
    case .profile: "Profile"
    case .soul: "Soul"
    case .projects: "Projects"
    case .autonomy: "Autonomy"
    case .duties: "Duties"
    case .memory: "Memory"
    }
  }

  var settingsIcon: String {
    switch self {
    case .chat: "bubble.left"
    case .overview: "gearshape"
    case .profile: "person.crop.circle"
    case .soul: "sparkles"
    case .projects: "folder"
    case .autonomy: "gauge.with.dots.needle.33percent"
    case .duties: "clock.arrow.circlepath"
    case .memory: "brain"
    }
  }
}
