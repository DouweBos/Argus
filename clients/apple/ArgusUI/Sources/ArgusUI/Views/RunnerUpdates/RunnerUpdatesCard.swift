import ArgusCore
import ArgusKit
import SwiftUI

/// Runner CLIs with a newer version, live from the host; nothing when all are current.
public struct RunnerUpdatesNotice: View {
  @Environment(HostStore.self) private var host

  public init() {}

  public var body: some View {
    if let updates = host.runnerUpdates?.updates, !updates.isEmpty {
      RunnerUpdatesCard(
        updates: updates, canControl: host.hasControl,
        onUpdate: { id in Task { await host.updateRunner(id) } },
        onUpdateAll: {
          let ids = updates.filter(\.isActionable).map(\.runnerId)
          Task { for id in ids { await host.updateRunner(id) } }
        },
        onDismiss: { id in Task { await host.dismissRunnerUpdate(id) } })
    }
  }
}

/// The runner updates card's look, apart from the host, for the gallery.
public struct RunnerUpdatesCard: View {
  @Environment(\.theme) private var theme
  let updates: [ArgusProtocol.RunnerUpdate]
  let canControl: Bool
  let onUpdate: (String) -> Void
  let onUpdateAll: () -> Void
  /// Nil dismisses every row.
  let onDismiss: (String?) -> Void
  @State private var expanded: Bool

  public init(
    updates: [ArgusProtocol.RunnerUpdate], canControl: Bool, expanded: Bool? = nil,
    onUpdate: @escaping (String) -> Void, onUpdateAll: @escaping () -> Void,
    onDismiss: @escaping (String?) -> Void
  ) {
    self.updates = updates
    self.canControl = canControl
    self.onUpdate = onUpdate
    self.onUpdateAll = onUpdateAll
    self.onDismiss = onDismiss
    _expanded = State(initialValue: expanded ?? (updates.count <= Self.foldsAbove))
  }

  /// More rows than this start folded to the header.
  static let foldsAbove = 3

  public var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      header
      if expanded {
        ForEach(updates, id: \.runnerId) { update in
          Rectangle().fill(theme.borderSubtle).frame(height: 1)
          RunnerUpdateRow(
            update: update, canControl: canControl, onUpdate: { onUpdate(update.runnerId) },
            onDismiss: { onDismiss(update.runnerId) })
        }
      }
      footer
    }
    .background(theme.bgSecondary)
    .clipShape(RoundedRectangle(cornerRadius: theme.radius, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: theme.radius, style: .continuous).stroke(theme.border, lineWidth: 1))
    .animation(.easeOut(duration: 0.15), value: expanded)
  }

  private var header: some View {
    HStack(alignment: expanded ? .top : .center, spacing: 10) {
      RunnerMarkStack(icons: updates.map(\.icon))
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.scaled(size: 13, weight: .semibold)).foregroundStyle(theme.text)
        if expanded {
          Text("Newer versions bring bug fixes, new models and features.")
            .font(.scaled(size: 11))
            .foregroundStyle(theme.textMuted)
            // Capped: the window's minimum size measures this at almost no width.
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if canControl, !updates.contains(where: { $0.status == .updating }) {
        RunnerUpdateDismissButton(label: "Dismiss all") { onDismiss(nil) }
      }
    }
    .padding(12)
  }

  @ViewBuilder private var footer: some View {
    let actionable = updates.filter(\.isActionable)
    HStack(spacing: 8) {
      Button {
        expanded.toggle()
      } label: {
        HStack(spacing: 4) {
          Text(expanded ? "Show less" : "Show more")
          Image(systemName: expanded ? "chevron.up" : "chevron.down").font(.scaled(size: 9, weight: .semibold))
        }
        .font(.scaled(size: 12, weight: .medium))
        .foregroundStyle(theme.textSecondary)
        .contentShape(Rectangle())
      }
      .buttonStyle(.argusPlain)
      Spacer(minLength: 4)
      if canControl, actionable.count > 1 {
        Btn(label: "Update all", tone: .primary, small: true, hugs: true, action: onUpdateAll).fixedSize()
      }
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .frame(minHeight: 36)
    .background(theme.bgTertiary.opacity(0.5))
    .overlay(alignment: .top) { Rectangle().fill(theme.borderSubtle).frame(height: 1) }
  }

  private var title: String {
    let pending = updates.filter { $0.status != .updated }.count
    if pending == 0 { return updates.count == 1 ? "Agent updated" : "Agents updated" }
    return pending == 1 ? "1 agent update" : "\(pending) agent updates"
  }
}

extension ArgusProtocol.RunnerUpdate {
  /// Can be started (again) from the card.
  var isActionable: Bool { status == .available || status == .failed }
}

/// Up to three runner marks, overlapping like avatars.
struct RunnerMarkStack: View {
  @Environment(\.theme) private var theme
  let icons: [ArgusProtocol.RunnerIcon?]

  var body: some View {
    HStack(spacing: -7) {
      ForEach(Array(icons.prefix(3).enumerated()), id: \.offset) { _, icon in
        RunnerMarkBadge(icon: icon, size: 24)
          .overlay(Circle().stroke(theme.bgSecondary, lineWidth: 2))
      }
    }
    .accessibilityHidden(true)
  }
}

/// A runner's mark on a round chip.
struct RunnerMarkBadge: View {
  @Environment(\.theme) private var theme
  let icon: ArgusProtocol.RunnerIcon?
  var size: CGFloat = 24

  var body: some View {
    RunnerIcon(icon, size: size * 0.55)
      .foregroundStyle(theme.text)
      .frame(width: size, height: size)
      .background(Circle().fill(theme.bgTertiary))
      .overlay(Circle().stroke(theme.border, lineWidth: 0.5))
  }
}

/// A small close button for a card or one of its rows.
struct RunnerUpdateDismissButton: View {
  @Environment(\.theme) private var theme
  let label: String
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: Icon.close)
        .font(.scaled(size: 10, weight: .semibold))
        .foregroundStyle(theme.textMuted)
        .frame(width: 22, height: 22)
        .contentShape(Rectangle())
    }
    .buttonStyle(.argusPlain)
    .accessibilityLabel(label)
    .help(label)
  }
}

#if DEBUG
  /// Every state the card takes, for the gallery: two behind, updates under way, folded, read-only.
  public struct RunnerUpdatesStatesStory: View {
    public init() {}

    public var body: some View {
      VStack(spacing: 12) {
        RunnerUpdatesCard(
          updates: GalleryFixtures.runnerUpdatesAvailable, canControl: true, onUpdate: { _ in }, onUpdateAll: {},
          onDismiss: { _ in })
        RunnerUpdatesCard(
          updates: GalleryFixtures.runnerUpdatesProgress, canControl: true, expanded: true, onUpdate: { _ in },
          onUpdateAll: {}, onDismiss: { _ in })
        RunnerUpdatesCard(
          updates: GalleryFixtures.runnerUpdatesProgress, canControl: true, onUpdate: { _ in }, onUpdateAll: {},
          onDismiss: { _ in })
        RunnerUpdatesCard(
          updates: GalleryFixtures.runnerUpdatesAvailable, canControl: false, onUpdate: { _ in }, onUpdateAll: {},
          onDismiss: { _ in })
      }
      .fixedSize(horizontal: false, vertical: true)
    }
  }
#endif
