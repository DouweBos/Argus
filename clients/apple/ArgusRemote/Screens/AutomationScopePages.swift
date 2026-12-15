import ArgusUI
import SwiftUI

/// The projects an automation may read, and the rest to add from.
struct AutomationProjectsPage: View {
  @Environment(HostStore.self) private var host
  @Binding var draft: RemoteAutomationDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      PhoneScopeGroup(
        "Projects", footer: "Repos its runs may read. New issues and pull requests are only watched here.",
        noun: "Projects", items: ScopeItems.projects(host.projects, picked: draft.repoRoots),
        selection: $draft.repoRoots, editable: host.hasControl,
        emptyMessage: "Add the projects its runs should work in.")
    }
  }
}

/// What feeds an automation work beyond its trigger.
struct AutomationSourcesPage: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Binding var draft: RemoteAutomationDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      PhoneScopeGroup(
        "Signal Sources", footer: "Signals each run reads when it starts.",
        noun: "Sources", items: ScopeItems.sources(store.sources, picked: draft.sourceIds),
        selection: $draft.sourceIds, editable: host.hasControl,
        emptyMessage: "Add a source to hand its runs issues and alerts.")
    }
  }
}

/// How far its runs may go, then the guardrails they're held to.
struct AutomationAutonomyPage: View {
  @Binding var draft: RemoteAutomationDetail

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      AutonomyRungsGroup(
        selection: $draft.autonomy,
        footer: "A ceiling: the computer takes the lowest of this, its own default and the project's cap.")
      GuardrailsGroup(guardrails: $draft.guardrails)
    }
  }
}

/// The autonomy ladder as rows, Inherit first.
struct AutonomyRungsGroup: View {
  @Binding var selection: RemoteAutonomy?
  var inheritTitle = "Inherit"
  var inheritCaption = "Use the computer's default."
  var footer: String?

  var body: some View {
    SettingsGroup("Autonomy", footer: footer) {
      PhoneChoiceRow(inheritTitle, caption: inheritCaption, systemImage: "arrow.turn.left.up", selected: selection == nil) {
        selection = nil
      }
      ForEach(RemoteAutonomy.allRungs, id: \.self) { rung in
        PhoneChoiceRow(rung.label, caption: rung.caption, systemImage: Self.symbol(rung), selected: selection == rung) {
          selection = rung
        }
      }
    }
  }

  static func symbol(_ rung: RemoteAutonomy) -> String {
    switch rung {
    case .propose: Icon.proposal
    case .draft: Icon.branch
    case .pr: Icon.pullRequest
    case .autoMerge: Icon.merge
    }
  }
}

/// The limits a run is held to, whatever its playbook says.
struct GuardrailsGroup: View {
  @Binding var guardrails: RemoteAutomationGuardrails

  var body: some View {
    SettingsGroup("Guardrails", footer: "Enforced on the computer, never in the prompt.") {
      GuardrailFields(guardrails: $guardrails)
    }
  }
}

/// Rows for the add pickers: the computer's projects and sources, plus any
/// still picked that it no longer lists, so they can be removed.
@MainActor
enum ScopeItems {
  static func projects(_ projects: [RemoteProject], picked: [String]) -> [PhonePickerSheet.Item] {
    AutomationFields.projectOptions(projects, picked: picked).map {
      .init(id: $0.id, label: $0.label, hint: $0.hint, systemImage: Icon.folder)
    }
  }

  static func sources(_ sources: [RemoteSignalSource], picked: [String]) -> [PhonePickerSheet.Item] {
    let known = Set(sources.map(\.id))
    return sources.map {
      .init(
        id: $0.id, label: $0.label, hint: $0.available ? nil : "not configured",
        systemImage: "antenna.radiowaves.left.and.right")
    }
      + picked.filter { !known.contains($0) }.map {
        .init(id: $0, label: $0, hint: "not on this computer", systemImage: "antenna.radiowaves.left.and.right")
      }
  }
}
