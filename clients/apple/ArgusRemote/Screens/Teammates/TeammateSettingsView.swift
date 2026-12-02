import ArgusUI
import SwiftUI

/// A teammate's settings: who it is and whether it's on, then a row per page
/// with what's set there. Each row opens a page that edits just that part.
struct TeammateSettingsView: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store

  let teammateId: String

  @State private var confirmingDelete = false

  private var detail: TeammatesStore.Detail? { store.detailById[teammateId] }

  var body: some View {
    Group {
      if let detail {
        SettingsPage {
          if let error = store.error { Banner(text: error, tone: .danger) }
          header(detail.teammate)
          SettingsGroup {
            ForEach(TeammatePage.settings, id: \.self) { page in
              NavigationLink(value: Route.teammate(id: teammateId, page: page)) {
                SettingsLinkRow(Self.title(page), systemImage: Self.symbol(page), value: summary(page, detail))
              }
              .buttonStyle(.settingsRow)
              .settingsRowFlush()
            }
          }
          if host.hasControl {
            SettingsGroup(footer: "Kept duties become standalone automations, paused.") {
              PhoneActionRow("Delete Teammate", systemImage: Icon.trash, destructive: true) {
                confirmingDelete = true
              }
            }
          }
        }
      } else {
        Loading(label: "Reading the teammate")
      }
    }
    .navigationTitle("Settings")
    .navigationBarTitleDisplayMode(.inline)
    .confirmationDialog(
      "Delete \(detail?.teammate.name ?? "this teammate")?", isPresented: $confirmingDelete,
      titleVisibility: .visible
    ) {
      Button("Delete, keep its duties") { delete(keepDuties: true) }
      Button("Delete with its duties", role: .destructive) { delete(keepDuties: false) }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("Kept duties become standalone automations, paused. Its memory and conversations are deleted.")
    }
    .liveRefresh(enabled: host.connection == .ready) {
      await store.loadDetail(id: teammateId)
      await store.loadMemories(teammateId: teammateId)
    }
  }

  private func header(_ teammate: TeammatesStore.Teammate) -> some View {
    SettingsGroup {
      HStack(spacing: 14) {
        TeammateAvatar(teammate: teammate, size: 52)
        VStack(alignment: .leading, spacing: 2) {
          Text(teammate.name)
            .font(.scaled(size: 18, weight: .semibold))
            .foregroundStyle(theme.text)
            .lineLimit(2)
          Text("@\(teammate.handle)").font(.scaled(size: 13)).foregroundStyle(theme.textSecondary)
          if !teammate.tagline.isEmpty {
            Text(teammate.tagline)
              .font(.scaled(size: 13))
              .foregroundStyle(theme.textSecondary)
              .fixedSize(horizontal: false, vertical: true)
              .padding(.top, 2)
          }
        }
      }
      .padding(.vertical, 4)
      if host.hasControl {
        SettingsToggleRow(
          "Enabled",
          description: teammate.enabled ? "Its duties run and it answers when mentioned." : "Paused: no duties run.",
          isOn: Binding(
            get: { teammate.enabled },
            set: { enabled in
              Task {
                await store.setEnabled(teammateId, enabled)
                await store.loadDetail(id: teammateId)
              }
            }))
      } else {
        SettingsRow("Status") {
          Badge(label: teammate.enabled ? "Enabled" : "Paused", tone: teammate.enabled ? .success : .muted)
        }
      }
    }
  }

  private func summary(_ page: TeammatePage, _ detail: TeammatesStore.Detail) -> String? {
    let teammate = detail.teammate
    switch page {
    case .profile: return "@\(teammate.handle)"
    case .soul:
      let lines = detail.soul.split(whereSeparator: \.isNewline).count
      return lines == 0 ? "Empty" : "\(lines) \(lines == 1 ? "line" : "lines")"
    case .projects:
      return PhoneAutomationSection.list(teammate.scope.repoRoots.map { root in
        host.projects.first { $0.repoRoot == root }?.name ?? (root as NSString).lastPathComponent
      })
    case .autonomy:
      return teammate.autonomy.flatMap { RemoteAutonomy(rawValue: $0.rawValue)?.label } ?? "Inherit"
    case .duties: return detail.duties.isEmpty ? "None" : "\(detail.duties.count)"
    case .memory:
      let count = store.memoriesById[teammateId]?.count ?? Int(detail.memoryCount)
      return count == 0 ? "None" : "\(count)"
    case .chat, .overview: return nil
    }
  }

  static func title(_ page: TeammatePage) -> String {
    switch page {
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

  static func symbol(_ page: TeammatePage) -> String {
    switch page {
    case .chat: Icon.chat
    case .overview: "gearshape"
    case .profile: Icon.person
    case .soul: "sparkles"
    case .projects: Icon.folder
    case .autonomy: "dial.medium"
    case .duties: Icon.automations
    case .memory: "brain"
    }
  }

  private func delete(keepDuties: Bool) {
    Task {
      guard await store.delete(teammateId, keepDuties: keepDuties) else { return }
      // The teammate and every page of it are gone.
      router.popToRoot()
    }
  }
}
