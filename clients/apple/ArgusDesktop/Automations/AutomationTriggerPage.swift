import ArgusCore
import ArgusUI
import SwiftUI

/// What starts a run: the kinds as rows with what each means, then the
/// picked kind's own fields.
struct AutomationTriggerPage: View {
  @Environment(HostStore.self) private var host
  @Environment(AutomationsStore.self) private var store
  @Binding var draft: RemoteAutomationDetail
  let rotateWebhook: () async -> RemoteWebhookSecret?
  /// The automation as the host holds it after a follow change.
  var followsChanged: (RemoteAutomationDetail) -> Void = { _ in }

  private var kinds: [RemoteAutomation.TriggerKind] {
    var kinds = RemoteAutomationDetail.triggerOptions.map(\.0)
    if host.slackConfigured || draft.triggerKind == .slack { kinds.append(.slack) }
    return kinds
  }

  var body: some View {
    Section {
      ForEach(kinds, id: \.self) { kind in
        ChoiceRow(
          title: kind.title, systemImage: kind.systemImage, caption: kind.choiceCaption,
          selected: draft.triggerKind == kind
        ) { draft.setTriggerKind(kind) }
      }
    } header: {
      Text("Starts")
    }
    .task { if host.slackOverview == nil { await host.loadSlackStatus() } }
    if draft.triggerKind != .manual { fields }
    if draft.triggerKind == .signal {
      SignalEventsSection(signal: signal, error: draft.signalError)
      // Only a saved signal trigger can follow: the host refuses the rest.
      if !draft.id.isEmpty, store.detailById[draft.id]?.triggerKind == .signal {
        SignalFollowingSection(automationId: draft.id, follows: draft.follows ?? [], changed: followsChanged)
      }
    }
  }

  private var fields: some View {
    Section {
      switch draft.triggerKind {
      case .slack:
        SlackTriggerRows(channel: $draft.slackChannel, match: $draft.slackMatch, text: optional(\.slackText))
      case .schedule:
        LabeledField("Cron") {
          TextField("Cron", text: optional(\.cron), prompt: Text("0 9 * * 1-5"))
            .font(.system(.body, design: .monospaced))
        }
        timeRows
      case .once:
        DatePicker("Run at", selection: onceDate, displayedComponents: [.date, .hourAndMinute])
          .environment(\.timeZone, draft.timezone.flatMap(TimeZone.init(identifier:)) ?? .current)
        if let error = draft.onceError { Text(error).foregroundStyle(.red) }
        timeRows
      case .signal:
        SignalLabelsRow(labels: signal.labels)
        FireRows(
          fire: Binding(get: { signal.wrappedValue.fire }, set: { signal.wrappedValue.setFire($0) }),
          maxRunsPerHour: signal.maxRunsPerHour, options: RemoteSignalFire.allCases)
        if signal.wrappedValue.fire == .daily {
          DailyTimeRow(dailyAt: signal.dailyAt, timezone: draft.timezone)
        }
      case .webhook:
        WebhookRows(webhook: webhook, rotate: rotateWebhook)
        FireRows(fire: webhook.fire, maxRunsPerHour: webhook.maxRunsPerHour)
      case .manual:
        EmptyView()
      }
    } header: {
      Text(draft.triggerKind.title)
    } footer: {
      if draft.triggerKind != .signal { Text(draft.triggerCaption) }
    }
  }

  @ViewBuilder private var timeRows: some View {
    LabeledField("Timezone") {
      TextField("Timezone", text: optional(\.timezone), prompt: Text(TimeZone.current.identifier))
    }
    if let preview = draft.schedulePreviewText() { SchedulePreviewRow(preview: preview) }
    Toggle(
      draft.triggerKind == .once
        ? "Still run if the computer was asleep at that time" : "Catch up after the computer was asleep",
      isOn: $draft.catchUp)
  }

  private var signal: Binding<RemoteAutomationSignal> {
    Binding(get: { draft.signal ?? .init() }, set: { draft.signal = $0 })
  }

  private var webhook: Binding<RemoteAutomationWebhook> {
    Binding(get: { draft.webhook ?? .init() }, set: { draft.webhook = $0 })
  }

  /// The picker edits an instant; the wire keeps the wall clock in the trigger's zone.
  private var onceDate: Binding<Date> {
    Binding(
      get: { draft.runAt.flatMap { OnceTime.date($0, timezone: draft.timezone) } ?? Date() },
      set: { draft.runAt = OnceTime.string($0, timezone: draft.timezone) })
  }

  private func optional(_ path: WritableKeyPath<RemoteAutomationDetail, String?>) -> Binding<String> {
    Binding(get: { draft[keyPath: path] ?? "" }, set: { draft[keyPath: path] = $0 })
  }
}

/// What a schedule means before it's saved, or why the host would reject it.
struct SchedulePreviewRow: View {
  let preview: SchedulePreviewText

  var body: some View {
    if let error = preview.error {
      Label(error, systemImage: "exclamationmark.triangle.fill")
        .foregroundStyle(.red)
    } else {
      LabeledContent("Next runs") {
        VStack(alignment: .trailing, spacing: 2) {
          if let headline = preview.headline { Text(headline).bold() }
          ForEach(preview.runs, id: \.self) { Text($0).monospacedDigit().foregroundStyle(.secondary) }
        }
      }
    }
  }
}

extension RemoteAutomation.TriggerKind {
  var title: String {
    switch self {
    case .schedule: "Schedule"
    case .once: "Once"
    case .signal: "Signal"
    case .webhook: "Webhook"
    case .manual: "Manual"
    case .slack: "Slack"
    }
  }

  var systemImage: String {
    switch self {
    case .schedule: "calendar.badge.clock"
    case .once: "calendar"
    case .signal: "dot.radiowaves.left.and.right"
    case .webhook: "link"
    case .manual: "hand.tap"
    case .slack: "number"
    }
  }

  /// One line on what picking it means.
  var choiceCaption: String {
    switch self {
    case .schedule: "On a repeating schedule, like weekday mornings."
    case .once: "Once at a set time, then it pauses itself."
    case .signal: "When an issue, pull request or CI run it watches changes."
    case .webhook: "When a signed request reaches its URL."
    case .manual: "Only when someone presses Run Now."
    case .slack: "When a matching message lands in a Slack channel."
    }
  }
}
