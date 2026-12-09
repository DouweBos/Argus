import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct SlackUntaggedChoiceTests {
  private func status(_ extra: String) throws -> ArgusProtocol.SlackStatus {
    let json = """
      {"team_id":"T1","configured":true,"state":"connected","error":null,"workspace":"Acme",
       "bot_name":"argus","owner":null,"claim_code":null,"default_project":null,"mappings":[],
       "allowed_users":[],"thread_count":0\(extra)}
      """
    return try JSONDecoder().decode(ArgusProtocol.SlackStatus.self, from: Data(json.utf8))
  }

  private func teammate(_ id: String, _ name: String, _ handle: String) throws -> ArgusProtocol.Teammate {
    let json = """
      {"id":"\(id)","name":"\(name)","handle":"\(handle)","tagline":"","color":"blue",
       "avatar":{"kind":"initials"},"enabled":false,"scope":{"repo_roots":[]},"source_ids":[],
       "autonomy":null,"guardrails":{"confidence_threshold":0.8,"max_concurrent_sessions":1,"max_files_changed":20,
       "max_cost_usd_per_run":5,"max_run_minutes":20,"path_denylist":[],"require_clean_ci":true,
       "retry_other_accounts":false,"push_to_existing_branches":false},
       "created_at":0,"updated_at":0}
      """
    return try JSONDecoder().decode(ArgusProtocol.Teammate.self, from: Data(json.utf8))
  }

  @Test func readsTheWorkspacesRoute() throws {
    #expect(SlackUntaggedChoice(try status(#","untagged_route":"teammate","untagged_teammate_id":"desk""#)) == .teammate("desk"))
    #expect(SlackUntaggedChoice(try status(#","untagged_route":"session""#)) == .session)
    #expect(!SlackUntaggedChoice.isSupported(try status("")))
  }

  @Test func listsTeammatesByNameThenSessions() throws {
    let team = [try teammate("rev", "PR Reviewer", "reviewer"), try teammate("desk", "Argus", "front-desk")]
    let options = SlackUntaggedChoice.options(teammates: team, current: .teammate("desk"))
    #expect(options.map(\.label) == ["Argus · @front-desk", "PR Reviewer · @reviewer", "A project session"])
  }

  @Test func keepsAFrontDeskNotCreatedYet() {
    let options = SlackUntaggedChoice.options(teammates: [], current: .teammate(nil))
    #expect(options.map(\.choice) == [.teammate(nil), .session])
  }
}
