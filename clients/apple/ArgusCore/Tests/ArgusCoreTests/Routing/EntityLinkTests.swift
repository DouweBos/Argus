import ArgusCore
import Foundation
import Testing

struct EntityLinkTests {
  @Test(arguments: [
    ("argus://sessions/s1/agents/a1", EntityLink.Kind.agent),
    ("argus://sessions/s1/agents", .session),
    ("argus://sessions/s1/git/history", .session),
    ("argus://automations/a1", .automation),
    ("argus://automations/a1/trigger", .automation),
    ("argus://automations/a1/runs/r1", .run),
    ("argus://automations/quick/runs/r1", .run),
    ("argus://teammates/t1", .teammate),
    ("argus://teammates/t1/memory", .teammate),
    ("argus://assistant", .assistant),
    ("argus://pull-requests/acme/web/12", .pullRequest),
    ("argus://issues/ENG-42", .issue),
    ("argus://inbox/proposals/p1", .proposal),
    ("argus://blueprints/b1", .blueprint),
    ("argus://devices/ios/ABC", .device),
    ("argus://usage/cost", .usage),
    ("argus://inbox", .inbox),
    ("argus://settings/keyboard", .settings),
    ("argus://settings", .settings),
    ("argus://notifications", .screen),
  ])
  func kind(link: String, kind: EntityLink.Kind) throws {
    #expect(try #require(EntityLink(string: link)).kind == kind)
  }

  @Test func keepsThePathAndQuery() throws {
    let link = try #require(EntityLink(string: "argus://automations/a1/runs/r1?host=mini"))
    #expect(link.path == "/automations/a1/runs/r1?host=mini")
  }

  @Test(arguments: ["https://argus.houwert.dev/automations", "argus-file:///tmp/a.swift", "argus://nowhere/at/all", "mailto:a@b.c"])
  func ignoresOtherLinks(link: String) {
    #expect(EntityLink(string: link) == nil)
  }
}
