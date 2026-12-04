import ArgusCore
import SwiftUI

/// The assistant's settings change, shown as what changed with an Undo that
/// puts it all back. Shared by the Mac and the phone.
public struct SettingsChangeCard: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host

  let change: SettingsChange

  public init(change: SettingsChange) {
    self.change = change
  }

  private var undone: Bool { host.assistantChanges[change.id]?.undone == true }
  private var undoing: Bool { host.assistantUndoing.contains(change.id) }
  /// Undo lives in the host's memory; a change from before a restart can't be.
  private var undoable: Bool { host.assistantChanges[change.id] != nil }

  public var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 6) {
        Image(systemName: Icon.settings)
          .font(.scaled(size: 11, weight: .semibold))
          .foregroundStyle(theme.accent)
        Text(change.scopeTitle)
          .font(.scaled(size: 11, weight: .semibold))
          .foregroundStyle(theme.accent)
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
      ForEach(change.rows) { row in
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          Text(row.label)
            .font(.scaled(size: 13, weight: .medium))
            .foregroundStyle(theme.text)
          Spacer(minLength: 8)
          Text(row.before)
            .font(.scaled(size: 13))
            .foregroundStyle(theme.textMuted)
            .strikethrough(!undone, color: theme.textMuted)
          Image(systemName: "arrow.right")
            .font(.scaled(size: 10, weight: .semibold))
            .foregroundStyle(theme.textMuted)
          Text(row.after)
            .font(.scaled(size: 13, weight: .semibold))
            .foregroundStyle(undone ? theme.textMuted : theme.text)
            .strikethrough(undone, color: theme.textMuted)
        }
        .lineLimit(1)
        .accessibilityElement(children: .combine)
      }
    }
    .padding(11)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(theme.accentSoft)
    .clipShape(RoundedRectangle(cornerRadius: theme.radiusSmall))
    .overlay(
      RoundedRectangle(cornerRadius: theme.radiusSmall).stroke(theme.accentBorder, lineWidth: 1))
  }
}
