import ArgusCore
import SwiftUI

/// A signal trigger's fields: which events, which labels, and how often it may run.
public struct SignalTriggerFields: View {
  @Binding var signal: RemoteAutomationSignal
  /// The automation's zone, which a daily run's time is read in.
  let timezone: String?

  public init(signal: Binding<RemoteAutomationSignal>, timezone: String? = nil) {
    self._signal = signal
    self.timezone = timezone
  }

  public var body: some View {
    ToggleList(
      title: "Events",
      options: Self.eventOptions(picked: signal.on).map { .init(id: $0.rawValue, label: $0.label) },
      selection: selection)
    ToggleList(
      title: "In what it follows",
      options: RemoteSignalEvent.followGroups.flatMap { group in
        group.events.map {
          ToggleList.Option(
            id: $0.rawValue, label: $0.label, hint: "\(group.source) · \($0.followHint ?? "")",
            icon: SignalEventPicker.sourceSymbol(group.source))
        }
      },
      selection: selection)
    VStack(alignment: .leading, spacing: 4) {
      MutedText("Labels — \(AutomationTriggerText.labelsCaption)")
      ThemedTextField(
        placeholder: AutomationTriggerText.labelsPlaceholder,
        text: Binding(
          get: { AutomationTriggerText.labelsText(signal.labels) },
          set: { signal.labels = AutomationTriggerText.labels($0) }),
        mono: true, input: .code)
    }
    FireFields(
      fire: Binding(get: { signal.fire }, set: { signal.setFire($0) }), maxRunsPerHour: $signal.maxRunsPerHour,
      options: RemoteSignalFire.allCases)
    if signal.fire == .daily {
      SettingsRow("Time", description: "Every day, in \(DailyTime.zone(timezone).identifier).") {
        DatePicker(
          "Time",
          selection: Binding(
            get: { DailyTime.date(signal.dailyAt, timezone: timezone) },
            set: { signal.dailyAt = DailyTime.string($0, timezone: timezone) }),
          displayedComponents: .hourAndMinute
        )
        .environment(\.timeZone, DailyTime.zone(timezone))
      }
    }
  }

  /// Both lists write the same `on`, each switching only its own kinds.
  private var selection: Binding<[String]> {
    Binding(
      get: { signal.on.map(\.rawValue) },
      set: { signal.on = $0.map(RemoteSignalEvent.init(rawValue:)) })
  }

  /// The project events, plus any a newer computer set that this build can't name.
  public static func eventOptions(picked: [RemoteSignalEvent]) -> [RemoteSignalEvent] {
    SignalEventPicker.options(picked: picked)
  }
}

/// A webhook trigger's fields: its URL, its secret, and how often it may run.
public struct WebhookTriggerFields: View {
  @Environment(\.theme) private var theme
  @Binding var webhook: RemoteAutomationWebhook
  /// Nil until the automation is saved, or when the viewer can't change it.
  let rotate: (() async -> RemoteWebhookSecret?)?
  let saved: Bool

  @State private var secret: String?
  @State private var rotating = false

  public init(
    webhook: Binding<RemoteAutomationWebhook>, saved: Bool, rotate: (() async -> RemoteWebhookSecret?)?
  ) {
    self._webhook = webhook
    self.saved = saved
    self.rotate = rotate
  }

  public var body: some View {
    if !saved {
      MutedText(AutomationTriggerText.unsaved)
    } else {
      if let url = webhook.url {
        copyRow(url, label: "Copy URL")
      } else {
        MutedText(AutomationTriggerText.noUrl)
      }
      if let secret {
        VStack(alignment: .leading, spacing: 4) {
          copyRow(secret, label: "Copy secret")
          Text(AutomationTriggerText.secretOnce).font(.scaled(size: 13)).foregroundStyle(theme.warning)
        }
      }
      if let rotate {
        Btn(
          label: AutomationTriggerText.secretButton(hasSecret: webhook.hasSecret), tone: .secondary,
          small: true, hugs: true, busy: rotating
        ) {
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
      }
    }
    FireFields(
      fire: $webhook.fire, maxRunsPerHour: $webhook.maxRunsPerHour, options: RemoteSignalFire.webhookCases)
  }

  private func copyRow(_ value: String, label: String) -> some View {
    HStack(spacing: 8) {
      Text(value)
        .font(.scaled(size: 13).monospaced())
        .foregroundStyle(theme.text)
        .lineLimit(2)
        .truncationMode(.middle)
        .textSelection(.enabled)
        .frame(maxWidth: .infinity, alignment: .leading)
      IconBtn(systemName: Icon.copy, label: label) { Clipboard.copy(value) }
    }
    .padding(10)
    .background(theme.bgTertiary)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
  }
}

/// One run per event, one for the lot or one a day, and the hourly cap the
/// per-event modes keep.
struct FireFields: View {
  @Binding var fire: RemoteSignalFire
  @Binding var maxRunsPerHour: Double
  let options: [RemoteSignalFire]

  var body: some View {
    SettingsRow("Runs") {
      Picker("Runs", selection: $fire) {
        ForEach(options, id: \.self) { Text($0.label).tag($0) }
      }
      .pickerStyle(.menu)
      .clickable()
    }
    if fire != .daily {
      VStack(alignment: .leading, spacing: 4) {
        MutedText("Runs per hour — \(AutomationTriggerText.capCaption)")
        ThemedTextField(
          placeholder: String(Int(RemoteAutomationSignal.defaultRunsPerHour)),
          text: Binding(
            get: { String(Int(maxRunsPerHour)) },
            set: { typed in
              guard let value = Double(typed) else { return }
              maxRunsPerHour = AutomationTriggerText.clampRuns(value)
            }),
          keyboard: .decimalPad, mono: true, input: .code)
      }
    }
  }
}
