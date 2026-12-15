import ArgusCore
import ArgusUI
import SwiftUI

/// A signal trigger's events, one toggle row each, under the trigger section;
/// then the ones only Following fires, by source.
struct SignalEventsSection: View {
  @Environment(\.theme) private var theme
  @Binding var signal: RemoteAutomationSignal
  let error: String?

  var body: some View {
    let options = SignalTriggerFields.eventOptions(picked: signal.on)
    Section {
      ForEach(options, id: \.self) { event in
        Toggle(event.label, isOn: membership(event))
      }
    } header: {
      ScopeHeader(title: "Events", ids: options.map(\.rawValue), selection: rawSelection)
    } footer: {
      if let error {
        Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
      } else {
        Text(AutomationTriggerText.signalCaption)
      }
    }
    Section {
      ForEach(RemoteSignalEvent.followGroups, id: \.source) { group in
        ForEach(group.events, id: \.self) { event in
          Toggle(isOn: membership(event)) {
            Label {
              // Stacked by hand: the canvas lays a Label's two texts side by side.
              VStack(alignment: .leading, spacing: 2) {
                Text(event.label)
                Text("\(group.source) · \(event.followHint ?? "")")
                  .font(.scaled(.caption))
                  .foregroundStyle(theme.textSecondary)
              }
            } icon: {
              Image(systemName: SignalEventPicker.sourceSymbol(group.source)).foregroundStyle(.secondary).frame(width: 20)
            }
          }
        }
      }
    } header: {
      ScopeHeader(
        title: "Events in what it follows", ids: RemoteSignalEvent.followEvents.map(\.rawValue),
        selection: rawSelection)
    }
  }

  private var rawSelection: Binding<[String]> {
    Binding(
      get: { signal.on.map(\.rawValue) },
      set: { signal.on = $0.map(RemoteSignalEvent.init(rawValue:)) })
  }

  private func membership(_ event: RemoteSignalEvent) -> Binding<Bool> {
    Binding(
      get: { signal.on.contains(event) },
      set: { signal.on = SignalEventPicker.toggled(signal.on, event, isOn: $0) })
  }
}

/// A signal trigger's label filter, inside the trigger section.
struct SignalLabelsRow: View {
  @Binding var labels: [String]

  var body: some View {
    LabeledField {
      TextField(
        "Labels",
        text: Binding(
          get: { AutomationTriggerText.labelsText(labels) },
          set: { labels = AutomationTriggerText.labels($0) }),
        prompt: Text(AutomationTriggerText.labelsPlaceholder))
    } label: {
      Text("Labels")
      Text(AutomationTriggerText.labelsCaption)
    }
  }
}

/// One run per event, one for the lot or one a day, and the hourly cap the
/// per-event modes keep.
struct FireRows: View {
  @Binding var fire: RemoteSignalFire
  @Binding var maxRunsPerHour: Double
  var options: [RemoteSignalFire] = RemoteSignalFire.webhookCases

  var body: some View {
    Picker("Runs", selection: $fire) {
      ForEach(options, id: \.self) { Text($0.label).tag($0) }
    }
    if fire != .daily {
      LabeledContent {
        HStack(spacing: 6) {
          Text("\(Int(maxRunsPerHour))").monospacedDigit()
          Stepper(
            "Runs per hour",
            value: Binding(get: { maxRunsPerHour }, set: { maxRunsPerHour = AutomationTriggerText.clampRuns($0) }),
            in: RemoteAutomationSignal.runsPerHourRange
          )
          .labelsHidden()
        }
      } label: {
        Text("Runs per hour")
        Text(AutomationTriggerText.capCaption)
      }
    }
  }
}

/// A daily signal run's time of day, read in the automation's zone.
struct DailyTimeRow: View {
  @Binding var dailyAt: String?
  let timezone: String?

  var body: some View {
    DatePicker(
      selection: Binding(
        get: { DailyTime.date(dailyAt, timezone: timezone) },
        set: { dailyAt = DailyTime.string($0, timezone: timezone) }),
      displayedComponents: .hourAndMinute
    ) {
      Text("Time")
      Text("Every day, in \(DailyTime.zone(timezone).identifier). Events wait for this run.")
    }
    .environment(\.timeZone, DailyTime.zone(timezone))
  }
}

/// The webhook's address and secret. The secret shows once, straight after
/// it's made; the host keeps only its hash.
struct WebhookRows: View {
  @Binding var webhook: RemoteAutomationWebhook
  let rotate: () async -> RemoteWebhookSecret?

  @State private var secret: String?
  @State private var rotating = false

  var body: some View {
    LabeledContent("URL") {
      if let url = webhook.url {
        CopyableValue(value: url, help: "Copy URL")
      } else {
        Text(AutomationTriggerText.noUrl).foregroundStyle(.secondary)
      }
    }
    if let secret {
      LabeledContent {
        CopyableValue(value: secret, help: "Copy secret")
      } label: {
        Text("Secret")
        Text(AutomationTriggerText.secretOnce).foregroundStyle(.orange)
      }
    }
    HStack {
      Spacer()
      if rotating { ProgressView().controlSize(.small) }
      Button(AutomationTriggerText.secretButton(hasSecret: webhook.hasSecret)) {
        rotating = true
        Task {
          if let made = await rotate() {
            secret = made.secret
            webhook.hasSecret = true
            webhook.url = made.url
          }
          rotating = false
        }
      }
      .disabled(rotating)
    }
  }
}

/// A monospaced value that can be selected, with a copy button beside it.
private struct CopyableValue: View {
  let value: String
  let help: String

  var body: some View {
    HStack(spacing: 6) {
      Text(value)
        .font(.system(.body, design: .monospaced))
        .lineLimit(1)
        .truncationMode(.middle)
        .textSelection(.enabled)
      Button {
        Clipboard.copy(value)
      } label: {
        Image(systemName: Icon.copy)
      }
      .buttonStyle(.argusBorderless)
      .help(help)
      .accessibilityLabel(help)
    }
  }
}
