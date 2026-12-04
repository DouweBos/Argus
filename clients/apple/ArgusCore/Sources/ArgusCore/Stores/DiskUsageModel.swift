import ArgusKit
import Foundation
import Observation

/// What Argus could reclaim on disk and the policy behind it, for Settings on the Mac and the phone.
@MainActor
@Observable
public final class DiskUsageModel {
  public typealias Category = ArgusProtocol.DiskCategory
  public typealias Policy = ArgusProtocol.DiskCleanupPolicy

  public private(set) var usage: ArgusProtocol.DiskUsage?
  public private(set) var loading = false
  /// The categories being reclaimed right now; empty when idle.
  public private(set) var reclaiming: Set<Category> = []
  /// A Reclaim All is running, as opposed to one category's.
  public private(set) var reclaimingAll = false
  public private(set) var error: String?
  @ObservationIgnored private let backend: @MainActor () -> (any HostBackend)?

  public init(host: HostStore) {
    backend = { [weak host] in host?.backend }
  }

  public var policy: Policy? { usage?.policy }
  public var isReclaiming: Bool { reclaimingAll || !reclaiming.isEmpty }

  public func load() async {
    guard let backend = backend() else { return }
    loading = true
    defer { loading = false }
    do {
      usage = try await backend.request(ArgusProtocol.Methods.DiskUsage.self, .init())
      error = nil
    } catch {
      self.error = HostStore.describe(error)
    }
  }

  @discardableResult
  public func setPolicy(_ next: Policy) async -> Bool {
    guard let backend = backend() else { return false }
    let previous = usage
    usage?.policy = next
    do {
      usage?.policy = try await backend.request(ArgusProtocol.Methods.DiskSetPolicy.self, next)
      return true
    } catch {
      usage = previous
      self.error = HostStore.describe(error)
      return false
    }
  }

  /// Reclaims `categories`, or everything when nil, then re-measures.
  @discardableResult
  public func reclaim(_ categories: [Category]? = nil) async -> ArgusProtocol.DiskReclaim? {
    guard let backend = backend(), !isReclaiming else { return nil }
    reclaiming = Set(categories ?? usage?.categories.map(\.category) ?? [])
    reclaimingAll = categories == nil
    defer {
      reclaiming = []
      reclaimingAll = false
    }
    do {
      let result = try await backend.request(ArgusProtocol.Methods.DiskReclaim.self, .init(categories: categories))
      await load()
      return result
    } catch {
      self.error = HostStore.describe(error)
      return nil
    }
  }

  #if DEBUG
    /// Gallery stories render disk usage without a host.
    public func galleryFill(_ usage: ArgusProtocol.DiskUsage) { self.usage = usage }
  #endif
}
