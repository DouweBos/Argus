import ArgusUI
import SwiftUI

/// One page of a teammate's settings: profile, soul, projects or autonomy.
/// It edits a copy and saves from the top bar; nothing autosaves.
struct TeammateSettingsPage: View {
  @Environment(HostStore.self) private var host
  @Environment(TeammatesStore.self) private var store
  @Environment(AutomationsStore.self) private var automations
  @Environment(\.dismiss) private var dismiss

  let teammateId: String
  let page: TeammatePage

  @State private var draft: TeammateDraft?
  @State private var saved: TeammateDraft?
  @State private var saving = false

  private var canSave: Bool {
    guard let draft, host.hasControl else { return false }
    return draft != saved && draft.canSave && !saving && host.connection == .ready
  }

  var body: some View {
    Group {
      if let draft = Binding($draft) {
        content(draft)
      } else {
        Loading(label: "Reading the teammate")
      }
    }
    .safeAreaInset(edge: .top) {
      if let error = store.error {
        Banner(text: error, tone: .danger).padding(.horizontal, 16)
      }
    }
    .navigationTitle(TeammateSettingsView.title(page))
    .navigationBarTitleDisplayMode(.inline)
    .toolbar {
      if host.hasControl {
        ToolbarItem(placement: .confirmationAction) {
          Button(saving ? "Saving" : "Save") { save() }.disabled(!canSave)
        }
      }
    }
    .task { await load() }
  }

  @ViewBuilder
  private func content(_ draft: Binding<TeammateDraft>) -> some View {
    switch page {
    case .soul: TeammateSoulPage(draft: draft).disabled(!host.hasControl)
    case .projects: TeammateProjectsPage(draft: draft)
    case .autonomy: TeammateAutonomyPage(draft: draft).disabled(!host.hasControl)
    default: TeammateProfilePage(draft: draft).disabled(!host.hasControl)
    }
  }

  private func load() async {
    if page == .projects { await automations.loadSources() }
    guard let detail = await store.loadDetail(id: teammateId) else { return }
    let loaded = TeammateDraft(detail.teammate, soul: detail.soul)
    draft = loaded
    saved = loaded
  }

  private func save() {
    guard let draft, let saved else { return }
    saving = true
    Task {
      var ok = true
      var identity = draft
      identity.soul = saved.soul
      if identity != saved {
        ok = await store.update(teammateId, draft.patch, clear: draft.clearedFields)
      }
      if ok, draft.soul != saved.soul {
        ok = await store.saveSoul(teammateId, soul: draft.soul)
      }
      saving = false
      guard ok else { return }
      self.saved = draft
      await store.loadDetail(id: teammateId)
      dismiss()
    }
  }
}

/// Name, handle, tagline and look.
private struct TeammateProfilePage: View {
  @Environment(\.theme) private var theme
  @Binding var draft: TeammateDraft

  var body: some View {
    SettingsPage {
      HStack {
        Spacer()
        VStack(spacing: 6) {
          TeammateAvatar(name: draft.name, color: draft.color, avatar: draft.avatar, size: 72)
          Text(draft.name.isEmpty ? "Unnamed" : draft.name)
            .font(.scaled(size: 17, weight: .semibold))
            .foregroundStyle(theme.text)
          Text("@\(draft.handle)").font(.scaled(size: 13)).foregroundStyle(theme.textSecondary)
        }
        Spacer()
      }
      SettingsGroup("Identity", footer: "Type @\(draft.handle.isEmpty ? "handle" : draft.handle) in Slack or Linear to reach it.") {
        SettingsRow("Name", stacked: true) {
          ThemedTextField(placeholder: "Name", text: $draft.name, input: .name)
        }
        SettingsRow("Handle", stacked: true) {
          ThemedTextField(placeholder: "handle", text: $draft.handle, mono: true, input: .code)
        } detail: {
          if !draft.handle.isEmpty, let error = draft.handleError {
            Text(error).font(.scaled(size: 12)).foregroundStyle(theme.error)
          }
        }
        SettingsRow("Tagline", stacked: true) {
          ThemedTextField(placeholder: "One line about what it does", text: $draft.tagline)
        }
      }
      SettingsGroup("Look") {
        TeammateLookPicker(name: draft.name, color: $draft.color, symbol: $draft.symbol)
      }
    }
  }
}

/// Its persona in Markdown, which every conversation and duty starts from.
private struct TeammateSoulPage: View {
  @Environment(HostStore.self) private var host
  @Binding var draft: TeammateDraft
  @State private var revising = false

  var body: some View {
    SettingsPage {
      SettingsGroup(footer: "Its persona, in Markdown. Every conversation and duty starts from it.") {
        ThemedTextField(
          placeholder: "Who it is and how it works", text: $draft.soul,
          multiline: true, lines: 12...40, mono: true)
        if host.hasControl {
          PhoneActionRow("Rewrite with Claude", systemImage: Icon.draft) { revising = true }
            .disabled(draft.soul.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
      }
    }
    .sheet(isPresented: $revising) {
      ReviseSoulSheet(soul: draft.soul, name: draft.name) { draft.soul = $0 }
    }
  }
}

/// The projects it looks after, each with the autonomy it works at there,
/// then the signal sources that feed it work.
private struct TeammateProjectsPage: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var automations
  @Binding var draft: TeammateDraft

  var body: some View {
    SettingsPage {
      PhoneScopeGroup(
        "Projects",
        footer: "A project's autonomy replaces the teammate's there; the project's own ceiling still applies.",
        noun: "Projects", items: ScopeItems.projects(host.projects, picked: draft.repoRoots),
        selection: $draft.repoRoots, editable: host.hasControl,
        emptyMessage: "Add the projects its duties and conversations may work in."
      ) { item in
        MenuChip("Autonomy in \(item.label)", selection: autonomy(item.id), options: rungOptions)
          .disabled(!host.hasControl)
      }
      PhoneScopeGroup(
        "Signal sources", noun: "Sources",
        items: ScopeItems.sources(automations.sources, picked: draft.sourceIds),
        selection: $draft.sourceIds, editable: host.hasControl,
        emptyMessage: "Add a source to hand it issues and alerts.")
    }
  }

  private var rungOptions: [MenuChip<String>.Option] {
    [.init(value: "", label: draft.projectDefaultLabel, hint: "Follow the teammate's autonomy")]
      + RemoteAutonomy.allRungs.map { .init(value: $0.rawValue, label: $0.label, hint: $0.caption) }
  }

  private func autonomy(_ root: String) -> Binding<String> {
    Binding(
      get: { draft.projectAutonomy[root]?.rawValue ?? "" },
      set: { draft.projectAutonomy[root] = RemoteAutonomy(rawValue: $0) })
  }
}

/// Its autonomy everywhere a project doesn't override it, and its guardrails.
private struct TeammateAutonomyPage: View {
  @Binding var draft: TeammateDraft

  var body: some View {
    SettingsPage {
      AutonomyRungsGroup(
        selection: $draft.autonomy,
        footer: "A ceiling for its duties and its chat; the computer takes the lowest of this and its own caps. "
          + "Projects can override it.")
      GuardrailsGroup(guardrails: $draft.guardrails)
    }
  }
}
