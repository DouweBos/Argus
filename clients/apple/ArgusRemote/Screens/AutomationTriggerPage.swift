import ArgusUI
import SwiftUI

/// When an automation runs: the kinds as rows to pick from, then the picked kind's fields.
struct AutomationTriggerPage: View {
  @Environment(\.theme) private var theme
  @Environment(AutomationsStore.self) private var store
  @Binding var draft: RemoteAutomationDetail
  let rotateWebhook: (() async -> RemoteWebhookSecret?)?
  /// The automation as the host holds it after a follow change.
  var followsChanged: (RemoteAutomationDetail) -> Void = { _ in }

  private static let kinds: [RemoteAutomation.TriggerKind] = [.schedule, .once, .signal, .webhook, .manual]

  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      SettingsGroup("Trigger") {
        ForEach(Self.kinds, id: \.self) { kind in
          PhoneChoiceRow(
            Self.title(kind), caption: Self.caption(kind), systemImage: Self.symbol(kind),
            selected: draft.triggerKind == kind
          ) { draft.setTriggerKind(kind) }
        }
        // The phone can't pick a Slack channel, so a Slack trigger is shown, not offered.
        if draft.triggerKind == .slack {
          PhoneChoiceRow(
            "Slack message", caption: "Change a Slack trigger in Argus on the Mac.", systemImage: Icon.chat,
            selected: true
          ) {}
        }
      }
      fields
    }
  }

  @ViewBuilder
  private var fields: some View {
    switch draft.triggerKind {
    case .schedule: schedule
    case .once: once
    case .signal:
      SettingsGroup("Events", footer: AutomationTriggerText.signalCaption) {
        SignalTriggerFields(
          signal: Binding(get: { draft.signal ?? .init() }, set: { draft.signal = $0 }), timezone: draft.timezone)
        if let error = draft.signalError { errorText(error) }
      }
      // Only a saved signal trigger can follow: the host refuses the rest.
      if !draft.id.isEmpty, store.detailById[draft.id]?.triggerKind == .signal {
        AutomationFollowingGroup(automationId: draft.id, follows: draft.follows ?? [], changed: followsChanged)
      }
    case .webhook:
      SettingsGroup("Webhook", footer: AutomationTriggerText.webhookCaption) {
        WebhookTriggerFields(
          webhook: Binding(get: { draft.webhook ?? .init() }, set: { draft.webhook = $0 }),
          saved: !draft.id.isEmpty, rotate: rotateWebhook)
      }
    case .slack:
      SettingsGroup("Slack") {
        SettingsRow("Channel") {
          Text(draft.slackChannel.map { "#\($0.name)" } ?? "Not set").font(.scaled(size: 15))
        }
        SettingsRow("Messages", description: AutomationText.slackMatch(draft.slackMatch, text: draft.slackText))
      }
    case .manual: EmptyView()
    }
  }

  private var schedule: some View {
    SettingsGroup("Schedule", footer: draft.triggerCaption) {
      SettingsRow("Cron", stacked: true) {
        ThemedTextField(
          placeholder: "0 9 * * 1-5", text: Binding(get: { draft.cron ?? "" }, set: { draft.cron = $0 }),
          mono: true, input: .code)
      }
      if let preview = draft.schedulePreviewText() { previewRow(preview) }
      timezoneRow
      SettingsToggleRow("Catch up after sleep", description: "Run once if the computer was asleep at the time.", isOn: $draft.catchUp)
    }
  }

  private var once: some View {
    SettingsGroup("Time", footer: draft.triggerCaption) {
      SettingsRow("Run at") {
        DatePicker("Run at", selection: onceDate, displayedComponents: [.date, .hourAndMinute])
          .environment(\.timeZone, onceZone)
      }
      if let error = draft.onceError { errorText(error) }
      timezoneRow
      SettingsToggleRow(
        "Run if asleep", description: "Still run if the computer was asleep at that time.", isOn: $draft.catchUp)
    }
  }

  private var timezoneRow: some View {
    SettingsRow("Time zone", stacked: true) {
      ThemedTextField(
        placeholder: TimeZone.current.identifier,
        text: Binding(get: { draft.timezone ?? "" }, set: { draft.timezone = $0 }), input: .code)
    }
  }

  private func previewRow(_ preview: SchedulePreviewText) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      if let error = preview.error {
        errorText(error)
      } else {
        if let headline = preview.headline {
          Text(headline).font(.scaled(size: 15)).foregroundStyle(theme.text)
        }
        ForEach(preview.runs, id: \.self) {
          Text($0).font(.scaled(size: 13)).foregroundStyle(theme.textSecondary).monospacedDigit()
        }
      }
    }
  }

  private func errorText(_ text: String) -> some View {
    Text(text).font(.scaled(size: 13)).foregroundStyle(theme.error)
  }

  private var onceZone: TimeZone {
    draft.timezone.flatMap(TimeZone.init(identifier:)) ?? .current
  }

  /// The picker edits an instant; the wire keeps the wall clock in the trigger's zone.
  private var onceDate: Binding<Date> {
    Binding(
      get: { draft.runAt.flatMap { OnceTime.date($0, timezone: draft.timezone) } ?? Date() },
      set: { draft.runAt = OnceTime.string($0, timezone: draft.timezone) })
  }

  static func title(_ kind: RemoteAutomation.TriggerKind) -> String {
    switch kind {
    case .schedule: "Schedule"
    case .once: "Once"
    case .signal: "Signal"
    case .webhook: "Webhook"
    case .manual: "Manual"
    case .slack: "Slack message"
    }
  }

  static func caption(_ kind: RemoteAutomation.TriggerKind) -> String {
    switch kind {
    case .schedule: "On a repeating schedule, like weekday mornings."
    case .once: "At one date and time, then it pauses itself."
    case .signal: "When GitHub, GitLab or Linear reports an event."
    case .webhook: "When a signed request reaches its URL."
    case .manual: "Only when someone presses Run Now."
    case .slack: "When a matching message lands in a Slack channel."
    }
  }

  static func symbol(_ kind: RemoteAutomation.TriggerKind) -> String {
    switch kind {
    case .schedule: "calendar.badge.clock"
    case .once: "calendar"
    case .signal: "bolt"
    case .webhook: Icon.link
    case .manual: "hand.tap"
    case .slack: Icon.chat
    }
  }
}
