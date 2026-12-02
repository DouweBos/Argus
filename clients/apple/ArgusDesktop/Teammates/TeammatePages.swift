import ArgusCore
import ArgusUI
import SwiftUI

/// `/teammates/:id/duties`: the automations it runs, each opening on the
/// automation screen. Bringing in an existing automation moves its memories.
struct TeammateDutiesView: View {
  @Environment(DesktopModel.self) private var model
  @Environment(TeammatesStore.self) private var store
  @Environment(AutomationsStore.self) private var automations
  let teammateId: String

  private var duties: [RemoteAutomation] {
    (store.detailById[teammateId]?.duties ?? []).compactMap(RemoteAutomation.init(wire:))
  }

  private var standalone: [RemoteAutomation] {
    automations.automations.filter { $0.teammateId == nil }
  }

  var body: some View {
    Form {
      Section {
        if duties.isEmpty {
          Text("No duties yet. Bring in an automation and it runs on its own trigger, as this teammate.")
            .foregroundStyle(.secondary)
        }
        ForEach(duties) { duty in
          Button { model.navigate(.automation(id: duty.id, runId: nil)) } label: {
            AutomationRow(automation: duty, lastRunAt: duty.lastRunAt).contentShape(.rect)
          }
          .buttonStyle(.argusPlain)
          .contextMenu {
            Button("Open") { model.navigate(.automation(id: duty.id, runId: nil)) }
            Button("Remove from Teammate") {
              Task { await store.removeDuty(teammateId: teammateId, automationId: duty.id) }
            }
          }
        }
      } header: {
        HStack {
          Text("Duties")
          Spacer()
          Menu("Add Automation") {
            ForEach(standalone) { automation in
              Button(automation.name) { Task { await add(automation.id) } }
            }
          }
          .menuStyle(.borderlessButton).fixedSize().clickable()
          .disabled(standalone.isEmpty)
        }
      } footer: {
        Text("A duty shares this teammate's memory and never goes further than its autonomy.")
      }
    }
    .formStyle(.grouped)
    .task { await automations.refresh() }
  }

  private func add(_ automationId: String) async {
    _ = await store.promote(automationId: automationId, into: teammateId)
    await store.loadDetail(id: teammateId)
    await automations.refresh()
  }
}

/// `/teammates/:id/memory`: what it remembers — one memory every duty and
/// conversation reads and writes.
struct TeammateMemoryView: View {
  @Environment(TeammatesStore.self) private var store
  let teammateId: String
  @State private var open: Selection?

  private struct Selection: Identifiable {
    let memory: RemoteAutomationMemory?
    var id: String { memory?.name ?? "+new" }
  }

  var body: some View {
    let memories = store.memoriesById[teammateId] ?? []
    Form {
      Section {
        if memories.isEmpty {
          Text("Nothing yet. Tell it to remember something, or let its duties save what they learn.")
            .foregroundStyle(.secondary)
        }
        ForEach(memories) { memory in
          Button { open = Selection(memory: memory) } label: {
            HStack {
              VStack(alignment: .leading, spacing: 2) {
                Text(memory.name).font(.system(.body, design: .monospaced))
                Text(memory.description).font(.scaled(.caption)).foregroundStyle(.secondary).lineLimit(1)
              }
              Spacer()
              Badge(label: memory.type.rawValue)
            }
            .contentShape(.rect)
          }
          .buttonStyle(.argusPlain)
        }
      } header: {
        HStack {
          Text("Memories")
          Spacer()
          Button("Add Memory") { open = Selection(memory: nil) }.controlSize(.small)
        }
      } footer: {
        Text("Plain markdown files on this host; up to 100.")
      }
    }
    .formStyle(.grouped)
    .task { await store.loadMemories(teammateId: teammateId) }
    .argusSheet(item: $open) { selection in
      TeammateMemoryEditorSheet(teammateId: teammateId, memory: selection.memory)
        .frame(minWidth: 560, minHeight: 520)
    }
  }
}

/// The settings pages that edit the teammate's draft: profile, soul, projects
/// and autonomy. The settings screen saves.
struct TeammateDraftPage: View {
  let page: TeammatePage
  @Binding var draft: TeammateDraft
  @State private var revising = false

  var body: some View {
    switch page {
    case .profile: profile
    case .soul: soul
    case .projects:
      ProjectScopeSection(
        selection: $draft.repoRoots,
        footer: "Projects it looks after; new duties start here. Its autonomy in one replaces the teammate's there, "
          + "higher or lower; the project's own ceiling still applies."
      ) { root in
        ProjectAutonomyPicker(draft: $draft, repoRoot: root)
      }
    case .autonomy:
      AutonomyRungsSection(
        autonomy: $draft.autonomy, inheritCaption: "Uses the app-wide default from Settings.",
        footer: "Every duty and conversation stops here, unless a project on the Projects page sets its own.")
      GuardrailsSection(guardrails: $draft.guardrails)
    default: EmptyView()
    }
  }

  @ViewBuilder private var profile: some View {
    Section {
      HStack(spacing: 14) {
        TeammateAvatar(name: draft.name, color: draft.color, avatar: draft.avatar, size: 52)
        VStack(alignment: .leading, spacing: 2) {
          Text(draft.name.isEmpty ? "Unnamed" : draft.name).font(.scaled(.title3).weight(.semibold))
          Text(draft.tagline.isEmpty ? "@\(draft.handle)" : draft.tagline).foregroundStyle(.secondary)
        }
      }
      .padding(.vertical, 4)
    }
    Section("Identity") {
      TextField("Name", text: $draft.name)
      TextField(text: $draft.handle) {
        Text("Handle")
        if let error = draft.handleError { Text(error).foregroundStyle(.red) } else { Text("How you mention it: @\(draft.handle)") }
      }
      TextField("Tagline", text: $draft.tagline, prompt: Text("Keeps CI green"))
    }
    Section("Look") {
      Picker("Colour", selection: $draft.color) {
        ForEach(TeammateDraft.colors, id: \.self) { Text($0.rawValue.capitalized).tag($0) }
      }
      Picker("Symbol", selection: $draft.symbol) {
        Text("Initials").tag(ArgusProtocol.TeammateSymbol?.none)
        ForEach(TeammateDraft.symbols, id: \.self) { symbol in
          Label(symbol.rawValue.capitalized, systemImage: TeammateAvatar.systemName(symbol))
            .tag(ArgusProtocol.TeammateSymbol?.some(symbol))
        }
      }
    }
  }

  private var soul: some View {
    Section {
      TextEditor(text: $draft.soul)
        .font(.system(.body, design: .monospaced))
        .scrollContentBackground(.hidden)
        .frame(minHeight: 360)
    } header: {
      HStack {
        Text("Soul")
        Spacer()
        Button("Rewrite with Claude", systemImage: "sparkles") { revising = true }.controlSize(.small)
      }
    } footer: {
      Text("Who it is and how it works, in markdown. Every duty and conversation starts from it.")
    }
    .argusSheet(isPresented: $revising) {
      SoulRewriteSheet(name: draft.name, soul: draft.soul) { draft.soul = $0 }
    }
  }
}

/// A project's autonomy: the teammate's own, or a rung replacing it there.
private struct ProjectAutonomyPicker: View {
  @Binding var draft: TeammateDraft
  let repoRoot: String

  var body: some View {
    Picker("Autonomy", selection: level) {
      Text(draft.projectDefaultLabel).tag(RemoteAutonomy?.none)
      Divider()
      ForEach(RemoteAutonomy.allRungs, id: \.self) { Text($0.label).tag(RemoteAutonomy?.some($0)) }
    }
    .pickerStyle(.menu)
    .labelsHidden()
    .fixedSize()
    .help("Its autonomy in this project")
  }

  private var level: Binding<RemoteAutonomy?> {
    Binding(get: { draft.projectAutonomy[repoRoot] }, set: { draft.projectAutonomy[repoRoot] = $0 })
  }
}

/// An instruction in, a rewritten soul shown beside it; Apply puts it in the editor.
private struct SoulRewriteSheet: View {
  @Environment(TeammatesStore.self) private var store
  @Environment(\.dismiss) private var dismiss
  let name: String
  let soul: String
  let apply: (String) -> Void

  @State private var instruction = ""
  @State private var rewritten: String?
  @State private var working = false

  var body: some View {
    NavigationStack {
      Form {
        Section {
          TextField(
            "Instruction", text: $instruction,
            prompt: Text("Be blunter, and always quote the failing line"), axis: .vertical
          )
          .lineLimit(2...5)
        } footer: {
          Text("Claude rewrites the soul around this, keeping the rest. Nothing is saved until you press Save.")
        }
        if let rewritten {
          Section("Rewritten") {
            Text(rewritten).font(.system(.body, design: .monospaced)).textSelection(.enabled)
          }
        }
        if let error = store.error {
          Text(error).foregroundStyle(.secondary)
        }
      }
      .formStyle(.grouped)
      .navigationTitle("Rewrite \(name)'s Soul")
      .toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) {
          if let rewritten {
            Button("Apply") {
              apply(rewritten)
              dismiss()
            }
          } else {
            Button(working ? "Rewriting" : "Rewrite") { rewrite() }
              .disabled(working || instruction.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
          }
        }
      }
    }
    .frame(minWidth: 560, minHeight: 420)
  }

  private func rewrite() {
    working = true
    Task {
      rewritten = await store.reviseSoul(name: name, soul: soul, instruction: instruction)
      working = false
    }
  }
}
