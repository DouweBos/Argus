import ArgusCore
import ArgusKit
import SwiftUI

/// What the assistant changed (settings, an automation, a teammate, a blueprint or a widget), with an
/// Undo that puts it all back. Shared by the Mac and the phone.
public struct AssistantChangeCard: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(\.openEntityLink) private var openEntityLink

  let change: AssistantChangeSummary

  public init(change: AssistantChangeSummary) {
    self.change = change
  }

  private var stored: ArgusProtocol.AssistantChange? { host.assistantChanges[change.id] }
  private var undone: Bool { stored?.undone == true }
  private var undoing: Bool { host.assistantUndoing.contains(change.id) }
  private var catchUp: AssistantChangeSummary.CatchUpState? { change.catchUpState(stored: stored) }
  /// Undo lives in the host's memory; a change from before a restart can't be.
  private var undoable: Bool { change.undoable && stored?.undoable == true }

  private var icon: String {
    switch change.kind {
    case .automation: Icon.automations
    case .teammate: Icon.teammates
    case .blueprint: Icon.blueprint
    case .widget: Icon.widgets
    default: Icon.settings
    }
  }

  public var body: some View {
    Group {
      if let line = change.line {
        compact(line)
      } else {
        VStack(alignment: .leading, spacing: 8) {
          header
          ForEach(change.rows) { row in
            rowView(row)
          }
          if let preview = stored?.widget, !undone, change.action != .delete {
            WidgetChangePreview(preview: preview)
          }
        }
        .padding(11)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.accentSoft)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay(
      RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.accentBorder, lineWidth: 1))
    // A project agent's card shows outside the assistant's chat, where nothing loaded its Undo.
    .task(id: change.id) { if change.undoable { await host.ensureAssistantChange(id: change.id) } }
  }

  /// A teammate's change to itself, in the one line its reply carries.
  private func compact(_ line: String) -> some View {
    Group {
      if catchUp == nil {
        HStack(spacing: 8) {
          lineLabel(line)
          actions
        }
      } else {
        // Catch up and Undo side by side leave a phone's line no room: they drop below it.
        ViewThatFits(in: .horizontal) {
          HStack(spacing: 8) {
            lineLabel(line).fixedSize()
            Spacer(minLength: 8)
            actions
          }
          VStack(alignment: .trailing, spacing: 6) {
            HStack(spacing: 8) { lineLabel(line) }
            HStack(spacing: 8) { actions }
          }
        }
      }
    }
    .padding(.horizontal, 11)
    .padding(.vertical, 7)
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder
  private func lineLabel(_ line: String) -> some View {
    Image(systemName: icon)
      .font(.scaled(size: 11, weight: .semibold))
      .foregroundStyle(theme.accent)
    Text(line)
      .font(.scaled(size: 13))
      .foregroundStyle(undone ? theme.textMuted : theme.text)
      .strikethrough(undone, color: theme.textMuted)
      .lineLimit(2)
      .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder
  private var actions: some View {
    if let catchUp { catchUpButton(catchUp) }
    if undone {
      Text("Undone")
        .font(.scaled(size: 12, weight: .medium))
        .foregroundStyle(theme.textMuted)
    } else if undoable {
      Button {
        Task { await host.undoAssistantChange(id: change.id) }
      } label: {
        Label("Undo", systemImage: Icon.undo)
      }
      .buttonStyle(.secondary)
      .disabled(undoing)
    }
  }

  /// Catch up until its run starts, then a link to that run.
  @ViewBuilder
  private func catchUpButton(_ state: AssistantChangeSummary.CatchUpState) -> some View {
    switch state {
    case .offered:
      // Starting a run spends the runner, so a read-only device can't.
      if host.hasControl {
        Button {
          Task { await host.catchUpAssistantChange(id: change.id) }
        } label: {
          Label("Catch up", systemImage: Icon.history)
        }
        .buttonStyle(.secondary)
        .disabled(undoing)
      }
    case .started(let route):
      Button {
        openEntityLink?(EntityLink(route: route))
      } label: {
        Label("View run", systemImage: "arrow.right")
      }
      .buttonStyle(.secondary)
    }
  }

  private var header: some View {
    HStack(spacing: 6) {
      Image(systemName: icon)
        .font(.scaled(size: 11, weight: .semibold))
        .foregroundStyle(theme.accent)
      Text(change.title)
        .font(.scaled(size: 11, weight: .semibold))
        .foregroundStyle(theme.accent)
        .layoutPriority(1)
      if let subject = change.subject {
        Text(subject)
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textMuted)
          .truncationMode(.tail)
      }
      Spacer(minLength: 4)
      if undone {
        Badge(label: "undone")
      } else if undoable {
        Button {
          Task { await host.undoAssistantChange(id: change.id) }
        } label: {
          Label("Undo", systemImage: Icon.undo)
        }
        .buttonStyle(.secondary)
        .disabled(undoing)
      }
    }
    .lineLimit(1)
  }

  private func rowView(_ row: AssistantChangeSummary.Row) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Text(row.label)
        .font(.scaled(size: 13, weight: .medium))
        .foregroundStyle(theme.text)
        .layoutPriority(1)
      Spacer(minLength: 8)
      if let before = row.before {
        Text(before)
          .font(.scaled(size: 13))
          .foregroundStyle(theme.textMuted)
          .strikethrough(!undone, color: theme.textMuted)
      }
      if row.before != nil, row.after != nil {
        Image(systemName: "arrow.right")
          .font(.scaled(size: 10, weight: .semibold))
          .foregroundStyle(theme.textMuted)
      }
      if let after = row.after {
        Text(after)
          .font(.scaled(size: 13, weight: .semibold))
          .foregroundStyle(undone ? theme.textMuted : theme.text)
          .strikethrough(undone, color: theme.textMuted)
      }
    }
    .lineLimit(1)
    .accessibilityElement(children: .combine)
  }
}
