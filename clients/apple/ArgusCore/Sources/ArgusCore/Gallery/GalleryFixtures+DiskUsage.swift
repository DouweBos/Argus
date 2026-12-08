import ArgusKit
import Foundation

/// What Argus could reclaim: released folders, stale Xcode build data, orphaned
/// simulators, leftovers and declared build output, plus this morning's reclaim.
extension GalleryFixtures {
  private static let mb = 1_048_576.0

  public static var diskUsage: [String: String] {
    let now = Date().timeIntervalSince1970 * 1000
    let root = "/Users/sam/.argus/worktrees"
    func item(_ category: String, _ name: String, _ project: String?, _ path: String, mb size: Double?) -> [String: Any] {
      var out: [String: Any] = ["category": category, "name": name, "path": path]
      if let project { out["project_name"] = project }
      if let size { out["bytes"] = size * mb }
      return out
    }
    let categories: [(String, [[String: Any]])] = [
      (
        "free_slots",
        [
          item("free_slots", "slot-03", "storefront", "\(root)/storefront-argus-worktrees/slot-03", mb: 3_420),
          item("free_slots", "slot-04", "storefront", "\(root)/storefront-argus-worktrees/slot-04", mb: 3_310),
          item("free_slots", "slot-02", "mobile", "\(root)/mobile-argus-worktrees/slot-02", mb: 8_940),
        ]
      ),
      (
        "derived_data",
        [
          item("derived_data", "Mobile-feat-push-onboarding", "mobile", "~/Library/Developer/Xcode/DerivedData/Mobile-ahx", mb: 6_120),
          item("derived_data", "Mobile-spike-offline-cache", "mobile", "~/Library/Developer/Xcode/DerivedData/Mobile-bqz", mb: 5_470),
          item("derived_data", "Widgets-fix-timeline", "widgets", "~/Library/Developer/Xcode/DerivedData/Widgets-cfr", mb: 1_880),
          item("derived_data", "Mobile-fix-android-keyboard", "mobile", "~/Library/Developer/Xcode/DerivedData/Mobile-dpl", mb: 940),
        ]
      ),
      (
        "simulators",
        [
          item("simulators", "Argus · legacy-app · iPhone 16", "legacy-app", "~/Library/Developer/CoreSimulator/Devices/7F2C", mb: 2_260),
          item("simulators", "Argus · legacy-app · iPad Air", "legacy-app", "~/Library/Developer/CoreSimulator/Devices/91AB", mb: 1_730),
        ]
      ),
      (
        "leftovers",
        [
          item("leftovers", "fix-cart-badge.removing", "storefront", "\(root)/storefront-argus-worktrees/fix-cart-badge.removing", mb: 412),
          item("leftovers", "claude-tmp-3f9a", nil, "/private/tmp/claude-501/3f9a", mb: 86),
        ]
      ),
      (
        "disposable",
        [
          item("disposable", "slot-01", "api", "\(root)/api-argus-worktrees/slot-01", mb: 1_240),
          item("disposable", "slot-02", "docs", "\(root)/docs-argus-worktrees/slot-02", mb: 318),
        ]
      ),
    ]
    let summaries: [[String: Any]] = categories.map { name, items in
      ["category": name, "count": items.count, "bytes": items.reduce(0.0) { $0 + ($1["bytes"] as? Double ?? 0) }, "items": items]
    }
    let usage: [String: Any] = [
      "scanned_at": now - 120_000,
      "categories": summaries,
      "reclaimable_bytes": summaries.reduce(0.0) { $0 + ($1["bytes"] as? Double ?? 0) },
      "policy": ["enabled": true, "pool_max_free": 4, "pool_idle_days": 14, "auto_pause_idle_days": 7],
      "last_reclaim": [
        "at": now - 4 * 3_600_000.0, "trigger": "scheduled", "freed_bytes": 7_340 * mb, "removed": 9, "failed": 0,
      ],
    ]
    return [RemoteMethod.diskUsage.rawValue: GalleryJSON.encode(usage)]
  }

  /// Nothing to reclaim and the schedule off, as on a fresh install.
  public static var diskUsageEmpty: [String: String] {
    let usage: [String: Any] = [
      "scanned_at": Date().timeIntervalSince1970 * 1000,
      "categories": ["free_slots", "derived_data", "simulators", "leftovers", "disposable"].map {
        ["category": $0, "count": 0, "bytes": 0, "items": [Any]()] as [String: Any]
      },
      "reclaimable_bytes": 0,
      "policy": ["enabled": false, "pool_max_free": 4, "pool_idle_days": 14, "auto_pause_idle_days": 0],
    ]
    return [RemoteMethod.diskUsage.rawValue: GalleryJSON.encode(usage)]
  }
}
