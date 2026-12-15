import ArgusKit
import Foundation

/// One live Actions card's data: read at once, again every 10 seconds while the run or a check is
/// active, never again once it's done. Its view runs `follow` only while it's on screen, so a card
/// scrolled away or a backgrounded app stops reading. A failed or rate-limited read keeps the last
/// state, marked stale, and waits longer before the next.
@MainActor
@Observable
public final class CiCardFeed<Card: Sendable> {
  public private(set) var card: Card?
  /// When the shown card was read.
  public private(set) var lastRead: Date?
  /// The last read didn't land; the card shows "Updated 3m ago".
  public private(set) var stale = false
  /// Nothing was ever read and the host couldn't say why.
  public private(set) var failed = false
  /// This device may not read Actions (a scoped grant): no card, and no more reads.
  public private(set) var denied = false

  private let key: String

  public init(key: String) {
    self.key = key
    if let cached = CiCardCache.shared.entries[key], let card = cached.card as? Card {
      self.card = card
      lastRead = cached.read
    }
    denied = CiCardCache.shared.denied.contains(key)
  }

  /// Reads until the card is done or the task is cancelled.
  /// - Parameters:
  ///   - isActive: still going, so read again.
  ///   - isThrottled: a rate-limited answer, which keeps the last state rather than replacing it.
  public func follow(
    read: @escaping () async throws -> Card, isActive: (Card) -> Bool, isThrottled: (Card) -> Bool = { _ in false },
    interval: Duration = CiCards.refreshInterval, maxBackoff: Duration = CiCards.maxBackoff
  ) async {
    // A finished card read earlier in this launch costs nothing.
    if denied { return }
    if let card, !isActive(card), !stale { return }
    var wait = interval
    while !Task.isCancelled {
      do {
        let next = try await read()
        if isThrottled(next), card != nil {
          stale = true
          wait = min(wait * 2, maxBackoff)
        } else {
          store(next)
          wait = interval
        }
      } catch is CancellationError {
        return
      } catch {
        if Task.isCancelled { return }
        if CiCards.hidesCard(after: error) {
          denied = true
          CiCardCache.shared.denied.insert(key)
          return
        }
        stale = card != nil
        failed = card == nil
        wait = min(wait * 2, maxBackoff)
      }
      if let card, !isActive(card), !stale { return }
      do { try await Task.sleep(for: wait) } catch { return }
    }
  }

  private func store(_ next: Card) {
    let now = Date()
    card = next
    lastRead = now
    stale = false
    failed = false
    CiCardCache.shared.entries[key] = (next, now)
  }
}

/// The last read of each card this launch, so a card scrolled back into view (a new view) shows at
/// once, and a finished one isn't read again.
@MainActor
final class CiCardCache {
  static let shared = CiCardCache()
  var entries: [String: (card: any Sendable, read: Date)] = [:]
  /// Cards this device may not read, so a card scrolled back in doesn't ask again.
  var denied: Set<String> = []
}

extension HostStore {
  /// The key a run's card is cached under: one run, one card, however it was linked.
  public static func ciRunCardKey(runId: Int) -> String { "run:\(runId)" }

  /// A pull request card is listing live check rows (some pending or failing), so it opens on Checks.
  public static func ciChecksRowsShowing(repo: String, number: Int) -> Bool {
    let key = ciChecksCardKey(repo: repo, number: number, sessionId: nil)
    guard let card = CiCardCache.shared.entries[key]?.card as? ArgusProtocol.CiChecksCard else { return false }
    return card.unavailable == nil && CiCards.needsRows(card.rows)
  }

  public static func ciChecksCardKey(repo: String?, number: Int?, sessionId: String?) -> String {
    "checks:\(repo?.lowercased() ?? sessionId ?? "")#\(number.map(String.init) ?? "branch")"
  }
}
