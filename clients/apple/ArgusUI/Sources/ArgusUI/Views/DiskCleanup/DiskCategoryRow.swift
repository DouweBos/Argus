import ArgusCore
import ArgusKit
import SwiftUI

/// One category: icon, label, what it is and its size; opens to its largest items.
struct DiskCategoryRow: View {
  @Environment(\.theme) private var theme
  let entry: ArgusProtocol.DiskCategoryUsage
  let expanded: Bool
  let canReclaim: Bool
  let reclaiming: Bool
  let toggle: () -> Void
  let reclaim: () -> Void

  private static let itemsShown = 6

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      header
        .contentShape(.rect)
        .onTapGesture(perform: toggle)
        .clickable()
        .accessibilityAddTraits(.isButton)
        .accessibilityHint(expanded ? "Hides its items" : "Shows its items")
      #if os(iOS)
        // A phone can't spare the header's width for it.
        reclaimButton.padding(.leading, TextScale.shared(24) + 10)
      #endif
      if expanded {
        VStack(alignment: .leading, spacing: 8) {
          ForEach(Array(largest.enumerated()), id: \.offset) { _, item in DiskItemRow(item: item) }
          if entry.count > largest.count {
            Text("and \(entry.count - largest.count) more")
              .font(.scaled(size: 11.5))
              .foregroundStyle(theme.textMuted)
          }
        }
        .padding(.leading, TextScale.shared(24) + 10)
      }
    }
  }

  /// Released folders are never reclaimed on a schedule, so they get their own button.
  @ViewBuilder private var reclaimButton: some View {
    if entry.category == .freeSlots {
      Btn(label: "Reclaim", tone: .secondary, small: true, hugs: true, busy: reclaiming, action: reclaim)
        .disabled(!canReclaim)
    }
  }

  private var header: some View {
    HStack(spacing: 10) {
      SettingsRowIcon(DiskCleanupFormat.icon(entry.category))
      VStack(alignment: .leading, spacing: 2) {
        Text(DiskCleanupFormat.label(entry.category))
          .font(.scaled(size: 13, weight: .medium))
          .foregroundStyle(theme.text)
        Text(DiskCleanupFormat.about(entry.category))
          .font(.scaled(size: 11.5))
          .foregroundStyle(theme.textSecondary)
          .fixedSize(horizontal: false, vertical: true)
      }
      Spacer(minLength: 8)
      #if os(macOS)
        reclaimButton
      #endif
      VStack(alignment: .trailing, spacing: 2) {
        Text(DiskCleanupFormat.bytes(entry.bytes))
          .font(.scaled(size: 12, weight: .medium).monospacedDigit())
          .foregroundStyle(theme.text)
        Text(DiskCleanupFormat.count(entry))
          .font(.scaled(size: 11).monospacedDigit())
          .foregroundStyle(theme.textMuted)
      }
      Image(systemName: Icon.chevronRight)
        .font(.scaled(size: 11, weight: .semibold))
        .foregroundStyle(theme.textMuted)
        .rotationEffect(.degrees(expanded ? 90 : 0))
    }
  }

  private var largest: [ArgusProtocol.DiskItem] {
    Array(entry.items.sorted { ($0.bytes ?? 0) > ($1.bytes ?? 0) }.prefix(Self.itemsShown))
  }
}

struct DiskItemRow: View {
  @Environment(\.theme) private var theme
  let item: ArgusProtocol.DiskItem

  var body: some View {
    HStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 1) {
        Text(item.name)
          .font(.scaled(size: 12.5))
          .foregroundStyle(theme.text)
          .lineLimit(1)
          .truncationMode(.middle)
        Text(item.projectName.map { "\($0) · \(item.path)" } ?? item.path)
          .font(.scaled(size: 11))
          .foregroundStyle(theme.textMuted)
          .lineLimit(1)
          .truncationMode(.middle)
      }
      Spacer(minLength: 8)
      Text(item.bytes.map(DiskCleanupFormat.bytes) ?? "—")
        .font(.scaled(size: 11.5).monospacedDigit())
        .foregroundStyle(theme.textSecondary)
    }
    .accessibilityElement(children: .combine)
  }
}

enum DiskCleanupFormat {
  static func bytes(_ value: Double) -> String { WorktreeCleanupFormat.bytes(value) }

  static func label(_ category: DiskUsageModel.Category) -> String {
    switch category {
    case .freeSlots: "Released worktree folders"
    case .derivedData: "Xcode build data"
    case .simulators: "Simulators"
    case .leftovers: "Leftovers"
    case .disposable: "Disposable build output"
    default: category.rawValue
    }
  }

  static func about(_ category: DiskUsageModel.Category) -> String {
    switch category {
    case .freeSlots: "Reset folders kept so the next session's build caches stay warm."
    case .derivedData: "Build data of worktrees that no longer exist."
    case .simulators: "Simulators Argus created for projects you removed."
    case .leftovers: "Half-removed folders and agent temp files."
    case .disposable: "Files a project marked disposable in its settings."
    default: ""
    }
  }

  static func icon(_ category: DiskUsageModel.Category) -> String {
    switch category {
    case .freeSlots: "arrow.triangle.2.circlepath"
    case .derivedData: "hammer"
    case .simulators: Icon.simulator
    case .leftovers: Icon.archive
    case .disposable: "cube.transparent"
    default: Icon.drive
    }
  }

  static func count(_ entry: ArgusProtocol.DiskCategoryUsage) -> String {
    let n = entry.count
    let noun: String =
      switch entry.category {
      case .freeSlots: n == 1 ? "folder" : "folders"
      case .simulators: n == 1 ? "simulator" : "simulators"
      default: n == 1 ? "item" : "items"
      }
    return "\(n) \(noun)"
  }

  static func lastReclaim(_ reclaim: ArgusProtocol.DiskReclaim?) -> String? {
    guard let reclaim else { return nil }
    let kind = reclaim.trigger == .scheduled ? "Last automatic reclaim" : "Last reclaim"
    let when = WorktreeCleanupFormat.relative(ms: reclaim.at)
    let n = reclaim.removed
    var line =
      n == 0
      ? "\(kind) \(when) removed nothing"
      : "\(kind) \(when) removed \(n) item\(n == 1 ? "" : "s") and freed \(bytes(reclaim.freedBytes))"
    if reclaim.failed > 0 { line += "; \(reclaim.failed) couldn't be removed" }
    return line + "."
  }
}
