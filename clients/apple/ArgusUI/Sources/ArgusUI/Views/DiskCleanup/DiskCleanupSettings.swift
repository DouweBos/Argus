import ArgusCore
import ArgusKit
import SwiftUI

/// Settings → Worktrees → Disk, on the Mac and the phone: what Argus could
/// reclaim, the schedule that reclaims it, and how many released folders to keep.
public struct DiskCleanupSettings: View {
  public enum Field: String, Sendable {
    case enabled, poolMaxFree = "pool_max_free", poolIdleDays = "pool_idle_days"
    case autoPauseIdleDays = "auto_pause_idle_days"
  }

  let model: DiskUsageModel
  let canEdit: Bool
  let onChanged: (Field, String) -> Void
  @State private var expanded: Set<DiskUsageModel.Category>

  /// `expanded` opens those categories' item lists up front, for gallery stories.
  public init(
    model: DiskUsageModel, canEdit: Bool = true, expanded: Set<DiskUsageModel.Category> = [],
    onChanged: @escaping (Field, String) -> Void = { _, _ in }
  ) {
    self.model = model
    self.canEdit = canEdit
    self.onChanged = onChanged
    _expanded = State(initialValue: expanded)
  }

  public var body: some View {
    if let usage = model.usage {
      DiskUsageGroup(
        model: model, usage: usage, canEdit: canEdit, expanded: $expanded,
        automatic: binding(usage.policy, \.enabled, .enabled))
      pauseGroup(usage.policy)
      poolGroup(usage.policy)
    } else if let error = model.error {
      SettingsGroup("Disk") { SettingsRow("Couldn't measure disk usage", description: error) }
    } else {
      SettingsGroup("Disk") { Loading(label: "Measuring disk usage") }
    }
  }

  private func poolGroup(_ policy: DiskUsageModel.Policy) -> some View {
    SettingsGroup(
      "Reusable folders",
      footer: "A deleted session's folder is reset and kept for the next one, so its build caches stay warm."
    ) {
      SettingsRow("Folders kept", description: "Released folders each project keeps for reuse.") {
        Picker("Folders kept", selection: binding(policy, \.poolMaxFree, .poolMaxFree)) {
          Text("None, reuse off").tag(0)
          ForEach(WorktreeCleanupSettings.withCurrent([1, 2, 4, 8], policy.poolMaxFree), id: \.self) { n in
            Text(n == 1 ? "1 folder" : "\(n) folders").tag(n)
          }
        }
        .pickerStyle(.menu)
        .disabled(!canEdit)
      }
      SettingsRow("Remove unused after", description: "A released folder nobody picked up for this long goes.") {
        Picker("Remove unused after", selection: binding(policy, \.poolIdleDays, .poolIdleDays)) {
          Text("Never").tag(0)
          ForEach(WorktreeCleanupSettings.withCurrent([3, 7, 14, 30, 60], policy.poolIdleDays), id: \.self) { days in
            Text(days == 1 ? "After 1 day" : "After \(days) days").tag(days)
          }
        }
        .pickerStyle(.menu)
        .disabled(!canEdit)
      }
    }
  }

  private func pauseGroup(_ policy: DiskUsageModel.Policy) -> some View {
    let days = Binding<Int>(
      get: { policy.autoPauseIdleDays ?? Self.defaultAutoPauseDays },
      set: { value in
        guard value != (policy.autoPauseIdleDays ?? Self.defaultAutoPauseDays) else { return }
        var next = policy
        next.autoPauseIdleDays = value
        Task { if await model.setPolicy(next) { onChanged(.autoPauseIdleDays, "\(value)") } }
      })
    return SettingsGroup(
      "Paused sessions",
      footer: "A paused session keeps its chats, branch and pull request; Resume checks it out again and runs setup."
    ) {
      SettingsRow(
        "Pause idle sessions",
        description: "A session nobody has touched for this long is paused when everything in it is pushed: its folder is removed."
      ) {
        Picker("Pause idle sessions", selection: days) {
          Text("Never").tag(0)
          ForEach(WorktreeCleanupSettings.withCurrent([3, 7, 14, 30], days.wrappedValue), id: \.self) { n in
            Text(n == 1 ? "After 1 day" : "After \(n) days").tag(n)
          }
        }
        .pickerStyle(.menu)
        .disabled(!canEdit)
      }
    }
  }

  /// The host's default when it predates the setting.
  static let defaultAutoPauseDays = 7

  private func binding<V: Equatable>(
    _ policy: DiskUsageModel.Policy, _ key: WritableKeyPath<DiskUsageModel.Policy, V>, _ field: Field
  ) -> Binding<V> {
    Binding(
      get: { policy[keyPath: key] },
      set: { value in
        guard value != policy[keyPath: key] else { return }
        var next = policy
        next[keyPath: key] = value
        Task {
          if await model.setPolicy(next) { onChanged(field, "\(value)") }
        }
      })
  }
}

/// The schedule toggle, one row per category with something in it, and Reclaim All.
struct DiskUsageGroup: View {
  let model: DiskUsageModel
  let usage: ArgusProtocol.DiskUsage
  let canEdit: Bool
  @Binding var expanded: Set<DiskUsageModel.Category>
  let automatic: Binding<Bool>
  @State private var confirming: DiskReclaimScope?

  private var filled: [ArgusProtocol.DiskCategoryUsage] { usage.categories.filter { $0.count > 0 } }

  var body: some View {
    SettingsGroup("Disk", footer: DiskCleanupFormat.lastReclaim(usage.lastReclaim)) {
      SettingsToggleRow(
        "Reclaim automatically",
        description: "Every six hours, reclaim everything below except released worktree folders.",
        isOn: automatic
      )
      .disabled(!canEdit)
      ForEach(filled, id: \.category) { entry in
        DiskCategoryRow(
          entry: entry, expanded: expanded.contains(entry.category),
          canReclaim: canEdit && !model.isReclaiming, reclaiming: !model.reclaimingAll && model.reclaiming.contains(entry.category),
          toggle: { toggle(entry.category) }, reclaim: { confirming = .category(entry) })
      }
      if let error = model.error {
        SettingsRow("Couldn't reclaim", description: error)
      }
      SettingsRow(summary, description: scannedLine) {
        Btn(
          label: "Reclaim All", tone: .danger, small: true, icon: Icon.trash,
          busy: model.reclaimingAll
        ) { confirming = .all }
        .disabled(!canEdit || filled.isEmpty || model.isReclaiming)
      }
    }
    .confirmationDialog(
      confirming?.title(usage) ?? "", isPresented: Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } }),
      titleVisibility: .visible, presenting: confirming
    ) { scope in
      Button(scope.action, role: .destructive) {
        Task { await model.reclaim(scope.categories) }
      }
      Button("Cancel", role: .cancel) {}
    } message: { scope in
      Text(scope.message)
    }
  }

  private var summary: String {
    usage.reclaimableBytes > 0
      ? "\(DiskCleanupFormat.bytes(usage.reclaimableBytes)) reclaimable" : "Nothing to reclaim"
  }

  private var scannedLine: String {
    filled.isEmpty
      ? "Measured \(WorktreeCleanupFormat.relative(ms: usage.scannedAt)). Argus is only using what it needs."
      : "Measured \(WorktreeCleanupFormat.relative(ms: usage.scannedAt))."
  }

  private func toggle(_ category: DiskUsageModel.Category) {
    if expanded.contains(category) { expanded.remove(category) } else { expanded.insert(category) }
  }
}

/// What a Reclaim button is about to remove: everything, or one category.
enum DiskReclaimScope: Identifiable {
  case all
  case category(ArgusProtocol.DiskCategoryUsage)

  var id: String {
    if case .category(let entry) = self { return entry.category.rawValue }
    return "all"
  }

  var categories: [DiskUsageModel.Category]? {
    if case .category(let entry) = self { return [entry.category] }
    return nil
  }

  func title(_ usage: ArgusProtocol.DiskUsage) -> String {
    switch self {
    case .all: "Reclaim \(DiskCleanupFormat.bytes(usage.reclaimableBytes))?"
    case .category(let entry): "Reclaim \(DiskCleanupFormat.bytes(entry.bytes))?"
    }
  }

  var action: String {
    switch self {
    case .all: "Reclaim All"
    case .category(let entry): "Reclaim \(DiskCleanupFormat.label(entry.category))"
    }
  }

  var message: String {
    switch self {
    case .all:
      "Everything listed is deleted, released worktree folders included. The next session in those projects "
        + "starts from a fresh folder and rebuilds its caches."
    case .category(let entry) where entry.category == .freeSlots:
      "The next session in those projects starts from a fresh folder and rebuilds its caches."
    case .category:
      "These are deleted from disk. Nothing a session still uses is touched."
    }
  }
}
