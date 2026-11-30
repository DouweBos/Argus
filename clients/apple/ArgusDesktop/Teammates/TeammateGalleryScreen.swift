import ArgusCore
import ArgusUI
import SwiftUI

/// `/teammates/gallery`: a blank teammate, one described in a sentence, or a
/// starting one. Picking a template asks which projects it looks after, then
/// creates it paused, with its soul and duties.
struct TeammateGalleryScreen: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  @Environment(HostStore.self) private var host
  @State private var picked: TeammatesStore.Template?
  @State private var repoRoots: [String] = []
  @State private var creating = false
  @State private var describing: Bool
  /// The tallest card's natural height, so every card in the grid matches it.
  @State private var cardHeight: CGFloat = 0

  init(describing: Bool = false) {
    _describing = State(initialValue: describing)
  }

  private let columns = [GridItem(.adaptive(minimum: 260, maximum: 360), spacing: 14)]

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        LazyVGrid(columns: columns, alignment: .leading, spacing: 14) {
          StartCard(
            title: "Start from Scratch", symbol: "plus",
            detail: "A blank teammate to name and give duties yourself.", busy: creating
          ) { createBlank() }
          StartCard(
            title: "Describe It", symbol: "sparkles",
            detail: "Say what it should do; Claude drafts its first duty."
          ) { model.navigate(.describeTeammate) }
        }
        Text("Templates").font(.headline).padding(.top, 8)
        LazyVGrid(columns: columns, alignment: .leading, spacing: 14) {
          ForEach(store.templates) { template in
            TemplateCard(template: template, height: cardHeight) {
              repoRoots = host.projects.map(\.repoRoot)
              picked = template
            } measured: { cardHeight = max(cardHeight, $0) }
          }
        }
        .overlay {
          if store.templates.isEmpty { ProgressView().padding(40) }
        }
      }
      .padding(20)
      // A new width rewraps every card; measure again from scratch.
      .onGeometryChange(for: CGFloat.self, of: \.size.width) { _, _ in cardHeight = 0 }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .navigationTitle("New Teammate")
    .argusSheet(isPresented: $describing) { DescribeAutomationSheet(asTeammate: true) }
    // Closing the sheet a link opened leaves its route, so the link works again.
    .onChange(of: describing) { _, open in
      if !open, model.route == .describeTeammate { model.navigate(.teammateGallery) }
    }
    .navigationSubtitle("Each one starts paused; turn it on once you've read its duties")
    .argusSheet(item: $picked) { template in
      NavigationStack {
        Form {
          Section {
            HStack(spacing: 12) {
              TeammateAvatar(name: template.name, color: template.color, avatar: template.avatar, size: 40)
              VStack(alignment: .leading, spacing: 2) {
                Text(template.name).font(.headline)
                Text(template.tagline).foregroundStyle(.secondary)
              }
            }
          }
          ProjectScopeSection(selection: $repoRoots, footer: "Projects this teammate looks after.")
        }
        .formStyle(.grouped)
        .navigationTitle("Add \(template.name)")
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("Cancel") { picked = nil } }
          ToolbarItem(placement: .confirmationAction) {
            Button(creating ? "Adding" : "Add Teammate") { create(template) }.disabled(creating)
          }
        }
      }
      .frame(minWidth: 480, minHeight: 460)
    }
    .task {
      await host.refreshProjects()
      await store.loadTemplates()
    }
  }

  /// Paused and looking after every project, like a template; its profile is where it gets a name.
  private func createBlank() {
    creating = true
    Task {
      let input = ArgusProtocol.CreateTeammateInput(
        name: "New Teammate", enabled: false, scope: .init(repoRoots: host.projects.map(\.repoRoot)))
      let teammate = await store.create(input)
      creating = false
      if let teammate { model.navigate(.teammate(id: teammate.id, page: .profile)) }
    }
  }

  private func create(_ template: TeammatesStore.Template) {
    creating = true
    Task {
      let teammate = await store.createFromTemplate(template.id, repoRoots: repoRoots)
      creating = false
      picked = nil
      if let teammate { model.navigate(.teammate(id: teammate.id)) }
    }
  }
}

private struct TemplateCard: View {
  @Environment(\.theme) private var theme
  let template: TeammatesStore.Template
  let height: CGFloat
  let pick: () -> Void
  let measured: (CGFloat) -> Void

  var body: some View {
    Button(action: pick) {
      VStack(alignment: .leading, spacing: 10) {
        HStack(spacing: 10) {
          TeammateAvatar(name: template.name, color: template.color, avatar: template.avatar, size: 34)
          VStack(alignment: .leading, spacing: 1) {
            Text(template.name).fontWeight(.semibold)
            Text("@\(template.handle)").font(.scaled(.caption)).foregroundStyle(.secondary)
          }
          Spacer(minLength: 0)
          Badge(label: template.autonomy.rawValue)
        }
        Text(template.tagline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        VStack(alignment: .leading, spacing: 3) {
          ForEach(template.dutyNames, id: \.self) { duty in
            Label(duty, systemImage: Icon.automations).font(.scaled(.caption))
          }
        }
        if !needs.isEmpty {
          Text("Needs \(needs)").font(.scaled(.caption)).foregroundStyle(.secondary)
        }
      }
      .padding(14)
      .frame(maxWidth: .infinity, alignment: .topLeading)
      .onGeometryChange(for: CGFloat.self, of: \.size.height) { _, new in measured(new) }
      .frame(minHeight: height, alignment: .topLeading)
      .background(theme.surface, in: .rect(cornerRadius: 10))
      .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(theme.border))
      .contentShape(.rect)
    }
    .buttonStyle(.argusPlain)
  }

  private var needs: String {
    template.requires.map { $0.rawValue == "github" ? "GitHub" : $0.rawValue.capitalized }
      .joined(separator: " and ")
  }
}

/// One of the gallery's two starts that aren't a template.
private struct StartCard: View {
  @Environment(\.theme) private var theme
  let title: String
  let symbol: String
  let detail: String
  var busy = false
  let pick: () -> Void

  var body: some View {
    Button(action: pick) {
      HStack(spacing: 12) {
        Image(systemName: symbol)
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(theme.accent)
          .frame(width: 34, height: 34)
          .background(theme.accent.opacity(0.12), in: .circle)
        VStack(alignment: .leading, spacing: 2) {
          Text(title).fontWeight(.semibold)
          Text(detail).font(.scaled(.caption)).foregroundStyle(.secondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        Spacer(minLength: 0)
        if busy { ProgressView().controlSize(.small) }
      }
      .padding(14)
      .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
      .background(theme.surface, in: .rect(cornerRadius: 10))
      .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(theme.border))
      .contentShape(.rect)
    }
    .buttonStyle(.argusPlain)
    .disabled(busy)
  }
}
