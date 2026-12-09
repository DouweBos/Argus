import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

@Suite("Teammate draft")
struct TeammateDraftTests {
  private func teammate(autonomy: String? = "propose", overrides: String = "[]") throws -> ArgusProtocol.Teammate {
    let json = """
      {"id":"reviewer","name":"PR Reviewer","handle":"reviewer","tagline":"","color":"purple",
      "avatar":{"kind":"initials"},"enabled":true,"scope":{"repo_roots":["/r/argus","/r/web"]},
      "source_ids":[],"autonomy":\(autonomy.map { "\"\($0)\"" } ?? "null"),"project_autonomy":\(overrides),
      "guardrails":{"confidence_threshold":0.8,"max_concurrent_sessions":2,"max_files_changed":25,
      "max_cost_usd_per_run":0,"max_run_minutes":20,"path_denylist":[],"require_clean_ci":true,
      "retry_other_accounts":true,"push_to_existing_branches":false},"created_at":0,"updated_at":0}
      """
    return try ProtocolCodec.decoder.decode(ArgusProtocol.Teammate.self, from: Data(json.utf8))
  }

  @Test("reads the overrides and sends them back in scope order")
  func roundTrip() throws {
    let draft = TeammateDraft(
      try teammate(overrides: #"[{"repo_root":"/r/web","autonomy":"draft"},{"repo_root":"/r/argus","autonomy":"auto_merge"}]"#),
      soul: "")
    #expect(draft.projectAutonomy == ["/r/argus": .autoMerge, "/r/web": .draft])
    let sent = draft.patch.projectAutonomy ?? []
    #expect(sent.map(\.repoRoot) == ["/r/argus", "/r/web"])
    #expect(sent.map(\.autonomy.rawValue) == ["auto_merge", "draft"])
  }

  @Test("an edit dirties the draft; clearing every override sends an empty list")
  func dirty() throws {
    let saved = TeammateDraft(try teammate(overrides: #"[{"repo_root":"/r/argus","autonomy":"auto_merge"}]"#), soul: "")
    var draft = saved
    draft.projectAutonomy["/r/argus"] = nil
    #expect(draft != saved)
    #expect(draft.patch.projectAutonomy?.isEmpty == true)
    draft.projectAutonomy["/r/argus"] = .autoMerge
    #expect(draft == saved)
  }

  @Test("a project out of scope loses its override")
  func scoped() throws {
    var draft = TeammateDraft(try teammate(overrides: #"[{"repo_root":"/r/web","autonomy":"pr"}]"#), soul: "")
    draft.repoRoots = ["/r/argus"]
    #expect(draft.patch.projectAutonomy?.isEmpty == true)
  }

  @Test("the default names what it resolves to")
  func defaultLabel() throws {
    #expect(TeammateDraft(try teammate(), soul: "").projectDefaultLabel == "Default (Propose)")
    #expect(TeammateDraft(try teammate(autonomy: nil), soul: "").projectDefaultLabel == "Default (Inherit)")
  }

  @Test("a teammate without overrides decodes to none")
  func absent() throws {
    let draft = TeammateDraft(try teammate(overrides: "null"), soul: "")
    #expect(draft.projectAutonomy.isEmpty)
  }
}
