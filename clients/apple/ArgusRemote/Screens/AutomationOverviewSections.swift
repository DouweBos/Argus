import ArgusUI
import SwiftUI

/// The Overview's header: its icon (or the teammate's avatar), its name and
/// the sentence of what it does, whose linked parts open their settings page.
struct AutomationOverviewHeader: View {
  @Environment(\.theme) private var theme
  let automation: RemoteAutomation
  let teammate: ArgusProtocol.Teammate?
  let sentence: AutomationSentence?
  let open: (AutomationSection) -> Void

  var body: some View {
    HStack(alignment: .top, spacing: 14) {
      icon
      VStack(alignment: .leading, spacing: 6) {
        Text(automation.name)
          .font(.scaled(size: 22, weight: .semibold))
          .foregroundStyle(theme.text)
          .fixedSize(horizontal: false, vertical: true)
        if let sentence {
          AutomationSentenceText(sentence, open: open)
            .font(.scaled(size: 15))
            .foregroundStyle(theme.textSecondary)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  @ViewBuilder
  private var icon: some View {
    if let teammate {
      TeammateAvatar(teammate: teammate, size: 44)
    } else {
      Image(systemName: Icon.automations)
        .font(.scaled(size: 20, weight: .medium))
        .foregroundStyle(theme.accent)
        .frame(width: 44, height: 44)
        .background(theme.accentSoft, in: .rect(cornerRadius: theme.radiusSmall + 2))
    }
  }
}

/// One line of where it stands, and the one thing to do about it.
struct AutomationStatusLineView: View {
  @Environment(\.theme) private var theme
  let line: AutomationStatusLine
  /// Nil hides the action: this device can watch but not act.
  let act: ((AutomationStatusLine.Action) -> Void)?

  var body: some View {
    HStack(spacing: 10) {
      leading
      Text(line.text)
        .font(.scaled(size: 15))
        .foregroundStyle(line.isWarning ? theme.warning : theme.text)
        .lineLimit(2)
        .frame(maxWidth: .infinity, alignment: .leading)
      if let action = line.action, let act {
        Button(Self.title(action)) { act(action) }
          .buttonStyle(.bordered)
          .controlSize(.small)
      }
    }
    .padding(.horizontal, 14)
    .padding(.vertical, 10)
    .background(line.isWarning ? Tone.warning.soft(theme) : theme.surface, in: .rect(cornerRadius: theme.radiusSmall + 2))
  }

  @ViewBuilder
  private var leading: some View {
    switch line.state {
    case .running: StatusDot(tone: .accent, pulse: true).frame(width: 18)
    case .failed: icon(Icon.warning, theme.warning)
    case .paused: icon("pause.circle", theme.textMuted)
    case .scheduled: icon(Icon.clock, theme.textSecondary)
    case .onTrigger: icon("bolt", theme.textSecondary)
    }
  }

  private func icon(_ name: String, _ color: Color) -> some View {
    Image(systemName: name).font(.scaled(size: 14)).foregroundStyle(color).frame(width: 18)
  }

  static func title(_ action: AutomationStatusLine.Action) -> String {
    switch action {
    case .open: "Open"
    case .turnOn: "Turn On"
    case .openRun: "Open Run"
    }
  }
}

/// What the first run will do, with Run Now and what else would start it.
struct AutomationFirstRunCard: View {
  @Environment(\.theme) private var theme
  let detail: RemoteAutomationDetail
  let sentence: AutomationSentence
  let running: Bool
  /// Nil without control: the card only says what will happen.
  let runNow: (() -> Void)?
  let open: (AutomationSection) -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("It hasn't run yet")
        .font(.scaled(size: 15, weight: .semibold))
        .foregroundStyle(theme.text)
      AutomationSentenceText(sentence, open: open)
        .font(.scaled(size: 15))
        .foregroundStyle(theme.textSecondary)
      if let runNow {
        HStack(spacing: 12) {
          Button(running ? "Starting" : "Run Now", action: runNow)
            .buttonStyle(.borderedProminent)
            .disabled(running)
          if let wait = AutomationSentence.waitFor(detail) {
            Text(wait).font(.scaled(size: 13)).foregroundStyle(theme.textMuted)
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(16)
    .background(theme.surface, in: .rect(cornerRadius: theme.radiusSmall + 2))
    .overlay(RoundedRectangle(cornerRadius: theme.radiusSmall + 2).strokeBorder(theme.border))
  }
}

/// The newest three memories, then Show All opening the Memory page.
struct AutomationMemoryPreview: View {
  @Environment(\.theme) private var theme
  let memories: [RemoteAutomationMemory]
  let showAll: () -> Void

  var body: some View {
    SettingsGroup("Memory (\(memories.count))") {
      ForEach(memories.sorted { $0.updatedAt > $1.updatedAt }.prefix(3)) { memory in
        VStack(alignment: .leading, spacing: 3) {
          Text(memory.name)
            .font(.scaled(size: 14, weight: .semibold, design: .monospaced))
            .foregroundStyle(theme.text)
            .lineLimit(1)
          Text(memory.description)
            .font(.scaled(size: 13))
            .foregroundStyle(theme.textSecondary)
            .lineLimit(2)
        }
      }
      Button(action: showAll) { SettingsLinkRow("Show All", value: nil) { EmptyView() } }
        .buttonStyle(.settingsRow)
        .settingsRowFlush()
    }
  }
}

/// The Settings section at the bottom of the Overview: a row per page, each opening it.
struct AutomationSettingsRows: View {
  @Environment(HostStore.self) private var host
  let automation: RemoteAutomation
  let saved: RemoteAutomationDetail
  let draft: RemoteAutomationDetail
  let memoryCount: Int?

  var body: some View {
    let context = PhoneAutomationSection.Context(automation: automation, projects: host.projects, memoryCount: memoryCount)
    SettingsGroup("Settings") {
      ForEach(AutomationSection.allCases, id: \.self) { section in
        NavigationLink(value: Route.automationSection(id: automation.id, section: section)) {
          AutomationPageRow(
            section: section, value: PhoneAutomationSection.summary(section, draft, context),
            changed: section.changed(draft: draft, saved: saved), invalid: section.isInvalid(draft: draft))
        }
        .buttonStyle(.settingsRow)
        .settingsRowFlush()
      }
    }
  }
}

/// A settings page's row on the Overview: its icon, title, what it's set to,
/// and a dot for unsaved changes or a warning when it can't be saved.
struct AutomationPageRow: View {
  @Environment(\.theme) private var theme
  let section: AutomationSection
  let value: String?
  let changed: Bool
  let invalid: Bool

  var body: some View {
    HStack(spacing: 12) {
      SettingsRowIcon(PhoneAutomationSection.symbol(section))
      Text(PhoneAutomationSection.title(section))
        .font(.scaled(size: 15))
        .foregroundStyle(theme.text)
        .layoutPriority(1)
      if invalid {
        Image(systemName: Icon.warning)
          .font(.scaled(size: 12, weight: .semibold))
          .foregroundStyle(theme.warning)
          .accessibilityLabel("Can't be saved")
      } else if changed {
        Circle().fill(theme.accent).frame(width: 7, height: 7)
          .accessibilityLabel("Unsaved changes")
      }
      Spacer(minLength: 8)
      if let value {
        Text(value)
          .font(.scaled(size: 15))
          .foregroundStyle(theme.textSecondary)
          .lineLimit(1)
      }
      Image(systemName: Icon.chevronRight)
        .font(.scaled(size: 12, weight: .semibold))
        .foregroundStyle(theme.textMuted)
    }
    .padding(SettingsLayout.rowPadding)
    .frame(minHeight: 44)
    .contentShape(.rect)
  }
}

/// Everything past the enable switch and Run Now: the owning teammate, Duplicate, Move to Teammate and Delete.
struct AutomationMoreMenu: View {
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var teammates
  let automation: RemoteAutomation
  let teammate: ArgusProtocol.Teammate?
  let busy: Bool
  let duplicate: () -> Void
  let move: (String?) -> Void
  let delete: () -> Void

  var body: some View {
    Menu {
      if let teammateId = automation.teammateId {
        Button {
          router.push(.teammate(id: teammateId, page: .duties))
        } label: {
          Label(teammate?.name ?? "Teammate", systemImage: Icon.person)
        }
        Divider()
      }
      Button(action: duplicate) { Label("Duplicate", systemImage: Icon.copy) }
        .disabled(busy || host.connection != .ready)
      // A standalone automation becomes a teammate's duty; its memories move with it.
      if automation.teammateId == nil {
        Menu {
          Button { move(nil) } label: { Label("New Teammate", systemImage: Icon.plus) }
          Section("Teammates") {
            ForEach(teammates.summaries) { summary in
              Button(summary.teammate.name) { move(summary.teammate.id) }
            }
          }
        } label: {
          Label("Move to Teammate", systemImage: Icon.person)
        }
        .disabled(busy || host.connection != .ready)
      }
      Divider()
      Button(role: .destructive, action: delete) { Label("Delete", systemImage: Icon.trash) }
    } label: {
      Label("More", systemImage: Icon.ellipsis)
    }
    .task { if !teammates.loaded { await teammates.refresh() } }
  }
}
