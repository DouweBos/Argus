import ArgusKit
import Foundation

/// A signal trigger's Following list. The host captures `signal_follow_changed`
/// for each change, so nothing is tracked here.
extension AutomationsStore {
  private struct FollowResult: Decodable { let automation: RemoteAutomationDetail }

  /// Follow a pasted link, with the reason "Added by you". Returns the automation as it is now.
  public func followAdd(automationId: String, url: String) async -> RemoteAutomationDetail? {
    struct Params: Encodable {
      let automation_id: String
      let url: String
    }
    let link = url.trimmingCharacters(in: .whitespacesAndNewlines)
    return await follow(
      .automationsFollowAdd, Params(automation_id: automationId, url: link), automationId: automationId,
      failure: "Couldn't follow that link")
  }

  /// A new end, in milliseconds since 1970; nil follows it with no end.
  public func followExtend(automationId: String, followId: String, endsAt: Double?) async -> RemoteAutomationDetail? {
    struct Params: Encodable {
      let automation_id: String
      let follow_id: String
      let ends_at: Double?

      func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(automation_id, forKey: .automation_id)
        try c.encode(follow_id, forKey: .follow_id)
        // Null is "no end", so it has to be sent rather than omitted.
        try c.encode(ends_at, forKey: .ends_at)
      }
      enum CodingKeys: String, CodingKey { case automation_id, follow_id, ends_at }
    }
    return await follow(
      .automationsFollowExtend, Params(automation_id: automationId, follow_id: followId, ends_at: endsAt),
      automationId: automationId, failure: "Couldn't extend that follow")
  }

  public func followRemove(automationId: String, followId: String) async -> RemoteAutomationDetail? {
    struct Params: Encodable {
      let automation_id: String
      let follow_id: String
    }
    return await follow(
      .automationsFollowRemove, Params(automation_id: automationId, follow_id: followId),
      automationId: automationId, failure: "Couldn't stop following that")
  }

  /// One run of the duty, handed what already happened on these items and those
  /// derived from them. Nil when it couldn't start; a refused run comes back `skipped`.
  public func followCatchUp(automationId: String, followIds: [String]) async -> RemoteAutomationRun? {
    struct Params: Encodable {
      let automation_id: String
      let follow_ids: [String]
    }
    struct Result: Decodable { let run: RemoteAutomationRun }
    guard let backend = host.backend else { return nil }
    do {
      let run = try await backend.request(
        .automationsFollowCatchUp, Params(automation_id: automationId, follow_ids: followIds), as: Result.self
      ).run
      error = nil
      return run
    } catch {
      fail("Couldn't catch up on that", error)
      return nil
    }
  }

  private func follow<P: Encodable & Sendable>(
    _ method: RemoteMethod, _ params: P, automationId: String, failure: String
  ) async -> RemoteAutomationDetail? {
    guard let backend = host.backend else { return nil }
    do {
      let result = try await backend.request(method, params, as: FollowResult.self)
      detailById[automationId] = result.automation
      error = nil
      return result.automation
    } catch {
      fail(failure, error)
      return nil
    }
  }
}
