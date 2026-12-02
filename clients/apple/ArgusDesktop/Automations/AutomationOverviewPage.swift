import ArgusCore
import ArgusUI
import SwiftUI

/// `/automations/:id`: what it does and how it has gone — its track record,
/// when it runs next and every run so far. Its settings are the other pages.
struct AutomationOverviewPage: View {
  @Environment(DesktopModel.self) private var model
  @Environment(AutomationsStore.self) private var store
  let automation: RemoteAutomation
  /// The saved configuration, once loaded.
  let draft: RemoteAutomationDetail?

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 4) {
        Text(automation.name).font(.scaled(.title3).weight(.semibold))
        if !automation.description.isEmpty {
          Text(automation.description).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
        }
      }
      .padding(.vertical, 4)
      LabeledContent("Status", value: automation.enabled ? "On" : "Paused")
      LabeledContent("Trigger", value: draft.map(AutomationSummary.trigger) ?? Labels.triggerLabel(automation))
      if let preview = upcoming { SchedulePreviewRow(preview: preview) }
    }
    TrackRecordSection(calibration: store.calibrationById[automation.id])
    runHistory
  }

  /// When a paused or event-driven automation runs next is no question.
  private var upcoming: SchedulePreviewText? {
    guard automation.enabled, let draft, draft.triggerKind == .schedule || draft.triggerKind == .once else { return nil }
    return draft.schedulePreviewText()
  }

  private var runHistory: some View {
    let runs = store.runs(for: automation.id)
    return Section {
      if runs.isEmpty {
        Text("This automation has never run. Press Run Now to see what it does.")
          .foregroundStyle(.secondary)
      }
      ForEach(runs) { run in
        RunHistoryRow(run: run, title: run.triggerReason) {
          model.navigate(.automation(id: automation.id, runId: run.id))
        }
      }
    } header: {
      HStack {
        Text("Run history")
        Spacer()
        Text(AutomationText.plural(runs.count, "run")).foregroundStyle(.secondary)
      }
    }
  }
}

/// The track record, stated plainly: an automation that is wrong seven times
/// out of ten should read as wrong here.
private struct TrackRecordSection: View {
  let calibration: ArgusProtocol.AutomationCalibration?

  var body: some View {
    if let calibration, calibration.sample > 0 {
      Section {
        CalibrationStats(calibration)
      } header: {
        HStack {
          Text("Track record")
          Spacer()
          Text("last \(AutomationText.plural(Int(calibration.sample), "proposal"))")
            .foregroundStyle(.secondary)
        }
      }
    }
  }
}
