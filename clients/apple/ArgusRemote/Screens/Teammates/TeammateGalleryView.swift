import ArgusUI
import SwiftUI

/// New Teammate: a blank one, one drafted from a sentence, or a template.
/// Templates are created paused, on the projects picked here, and open on
/// their conversation.
struct TeammateGalleryView: View {
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store

  @State private var picked: TeammatesStore.Template?
  @State private var loaded = false
  @State private var creatingBlank = false

  var body: some View {
    Screen {
      if let error = store.error {
        Banner(text: error, tone: .danger)
      }
      TeammateStartCard(
        icon: Icon.plus, title: creatingBlank ? "Creating" : "Start from scratch",
        caption: "A blank teammate, paused. Name it and give it duties yourself.",
        onTap: canCreateBlank ? { createBlank() } : nil)
      TeammateStartCard(
        icon: Icon.agent, title: "Describe it",
        caption: "Say what it should do in a sentence. Its first duty is drafted for you to review.",
        onTap: host.hasControl ? { router.push(.describeTeammate) } : nil)
      SectionHeader(title: "Templates")
      if !loaded {
        Loading(label: "Reading templates")
      } else if store.templates.isEmpty {
        EmptyState(
          icon: Icon.person, title: "No templates",
          body: "This computer offered no starting teammates.")
      } else {
        MutedText("Each one starts paused, with its duties ready. Talk to it any time.")
        ForEach(store.templates) { template in
          TeammateTemplateCard(
            template: template, missing: missing(template),
            onTap: host.hasControl ? { picked = template } : nil)
        }
      }
    }
    .navigationTitle("New Teammate")
    .navigationBarTitleDisplayMode(.inline)
    .task {
      await store.loadTemplates()
      loaded = true
    }
    .sheet(item: $picked) { template in
      TeammateCreateSheet(template: template, missing: missing(template))
    }
  }

  private var canCreateBlank: Bool { host.hasControl && !creatingBlank && host.connection == .ready }

  /// Paused like a template, and opened on its profile so it gets a name.
  private func createBlank() {
    creatingBlank = true
    Task {
      let teammate = await store.create(.init(name: "New teammate", enabled: false))
      creatingBlank = false
      guard let teammate else { return }
      // Back from the new teammate lands on the list, not the gallery.
      router.replaceTop(with: .teammate(id: teammate.id, page: .profile), dropping: 1)
    }
  }

  /// What it needs that the computer hasn't connected. Git hosts aren't
  /// reported, so only what the computer can answer for is named.
  private func missing(_ template: TeammatesStore.Template) -> [String] {
    template.requires.compactMap { need in
      switch need {
      case .linear: host.linearConnected ? nil : "Linear"
      case .slack: "Slack"
      default: nil
      }
    }
  }
}

/// A way to start that isn't a template: blank, or described.
private struct TeammateStartCard: View {
  @Environment(\.theme) private var theme
  let icon: String
  let title: String
  let caption: String
  let onTap: (() -> Void)?

  var body: some View {
    Card(onTap: onTap) {
      HStack(alignment: .top, spacing: 12) {
        Image(systemName: icon)
          .font(.scaled(size: 16, weight: .semibold))
          .foregroundStyle(theme.accent)
          .frame(width: 40, height: 40)
          .background(theme.accent.opacity(0.15), in: .circle)
        VStack(alignment: .leading, spacing: 4) {
          Text(title).font(.scaled(size: 16, weight: .semibold)).foregroundStyle(theme.text)
          MutedText(caption)
        }
        Spacer(minLength: 0)
      }
    }
  }
}

/// One starting teammate: who it is and the duties it comes with.
private struct TeammateTemplateCard: View {
  @Environment(\.theme) private var theme
  let template: TeammatesStore.Template
  let missing: [String]
  let onTap: (() -> Void)?

  var body: some View {
    Card(onTap: onTap) {
      HStack(alignment: .top, spacing: 12) {
        TeammateAvatar(name: template.name, color: template.color, avatar: template.avatar, size: 40)
        VStack(alignment: .leading, spacing: 4) {
          HStack(spacing: 6) {
            Text(template.name).font(.scaled(size: 16, weight: .semibold)).foregroundStyle(theme.text)
            Spacer(minLength: 0)
            if !missing.isEmpty {
              Badge(label: "Needs \(missing.joined(separator: ", "))", tone: .warning)
            }
          }
          if !template.tagline.isEmpty { MutedText(template.tagline) }
          if !template.dutyNames.isEmpty {
            FlowRow(spacing: 6, rowSpacing: 6, packed: true) {
              ForEach(template.dutyNames, id: \.self) { duty in
                Badge(label: duty)
              }
            }
            .padding(.top, 2)
          }
        }
      }
    }
  }
}

/// Picks the projects the new teammate works on, then creates it.
private struct TeammateCreateSheet: View {
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var store
  @Environment(\.dismiss) private var dismiss

  let template: TeammatesStore.Template
  let missing: [String]

  @State private var repoRoots: [String] = []
  @State private var creating = false

  var body: some View {
    NavigationStack {
      Screen {
        if let error = store.error {
          Banner(text: error, tone: .danger)
        }
        TeammateTemplateCard(template: template, missing: missing, onTap: nil)
        if !missing.isEmpty {
          MutedText(
            "Connect \(missing.joined(separator: " and ")) in Argus on the Mac for every duty to work.")
        }
        Field(label: "Scope", caption: "The repos it may read and work in. Change them later in its profile.") {
          ToggleList(
            title: "Projects",
            options: AutomationFields.projectOptions(host.projects, picked: repoRoots),
            selection: $repoRoots,
            emptyMessage: "This computer has no projects registered.")
        }
      }
      .navigationTitle(template.name)
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Cancel") { dismiss() }
        }
        ToolbarItem(placement: .confirmationAction) {
          Button(creating ? "Creating" : "Create") { create() }
            .disabled(creating || repoRoots.isEmpty || host.connection != .ready)
        }
      }
    }
    .presentationDetents([.medium, .large])
  }

  private func create() {
    creating = true
    Task {
      let teammate = await store.createFromTemplate(template.id, repoRoots: repoRoots)
      creating = false
      guard let teammate else { return }
      dismiss()
      // Back from the new teammate lands on the list, not the gallery.
      router.replaceTop(with: .teammate(id: teammate.id, page: .chat(threadId: nil)), dropping: 1)
    }
  }
}
