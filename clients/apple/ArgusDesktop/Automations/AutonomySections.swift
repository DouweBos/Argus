import ArgusCore
import ArgusUI
import SwiftUI

/// The ladder, one row per rung with what it lets a run do. A ceiling request,
/// not a guarantee: the host takes the lowest of this, the app default and the project's.
struct AutonomyRungsSection: View {
  @Binding var autonomy: RemoteAutonomy?
  var inheritCaption = "Uses the app-wide default from Settings."
  var footer = "A project can cap it lower, never higher."

  var body: some View {
    Section {
      ChoiceRow(
        title: "Inherit", systemImage: "arrow.turn.left.up", caption: inheritCaption, selected: autonomy == nil
      ) { autonomy = nil }
      ForEach(RemoteAutonomy.allRungs, id: \.self) { rung in
        ChoiceRow(title: rung.label, systemImage: rung.systemImage, caption: rung.caption, selected: autonomy == rung) {
          autonomy = rung
        }
      }
    } header: {
      Text("Autonomy")
    } footer: {
      Text(footer)
    }
  }
}

/// The limits every run keeps to, whatever its rung.
struct GuardrailsSection: View {
  @Binding var guardrails: RemoteAutomationGuardrails

  var body: some View {
    Section("Guardrails") {
      number("Confidence threshold", "Below this, a proposal waits for you.", \.confidenceThreshold)
      number("Sessions at once", "Auto-started, in flight.", \.maxConcurrentSessions)
      number("Files changed", "A bigger branch is never pushed.", \.maxFilesChanged)
      number("Time limit (minutes)", "A run past this is stopped and marked failed.", \.maxRunMinutes)
      number(
        "Spend ceiling (USD)",
        guardrails.maxCostUsdPerRun > 0
          ? "A run crossing this finishes its turn, then stops." : "Off — a run spends what the work costs.",
        \.maxCostUsdPerRun)
      LabeledField {
        TextField(
          "Path denylist",
          text: Binding(
            get: { guardrails.pathDenylist.joined(separator: ", ") },
            set: { text in
              guardrails.pathDenylist = text.split(separator: ",")
                .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
            }),
          prompt: Text("infra/**, **/*.lock"))
      } label: {
        Text("Path denylist")
        Text("Paths a run may never change.")
      }
      Toggle("Require green CI before an auto-merge", isOn: $guardrails.requireCleanCi)
      Toggle(isOn: $guardrails.pushToExistingBranches) {
        Text("Allow pushing to branches it did not create")
        Text("Like fixing a contributor's pull request. Off keeps a run to its own branch.")
      }
      Toggle("Retry on another Claude account when a usage limit is hit", isOn: $guardrails.retryOtherAccounts)
    }
  }

  private func number(
    _ label: String, _ caption: String, _ path: WritableKeyPath<RemoteAutomationGuardrails, Double>
  ) -> some View {
    LabeledField {
      TextField(
        label, value: Binding(get: { guardrails[keyPath: path] }, set: { guardrails[keyPath: path] = max(0, $0) }),
        format: .number
      )
      .monospacedDigit()
    } label: {
      Text(label)
      Text(caption)
    }
  }
}

extension RemoteAutonomy {
  var systemImage: String {
    switch self {
    case .propose: "tray"
    case .draft: "pencil.line"
    case .pr: "arrow.triangle.pull"
    case .autoMerge: "arrow.triangle.merge"
    }
  }
}
