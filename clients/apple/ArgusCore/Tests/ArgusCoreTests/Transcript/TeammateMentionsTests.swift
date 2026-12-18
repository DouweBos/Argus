import ArgusCore
import ArgusKit
import Foundation
import Testing

@Suite("TeammateMentions")
struct TeammateMentionsTests {
  let team: [String: TeammateMentions.Target] = [
    "reviewer": .init(id: "t-rev", name: "PR Reviewer"),
    "ci-fixer": .init(id: "t-ci", name: "CI Fixer"),
  ]

  @Test("a teammate's @handle links to its page, labelled with its name")
  func links() {
    #expect(
      TeammateMentions.linked("@ci-fixer why is main red? Ask @reviewer.", teammates: team)
        == "[CI Fixer](argus://teammates/t-ci) why is main red? Ask [PR Reviewer](argus://teammates/t-rev).")
  }

  @Test("paths, emails, unknown handles and capitals stay as typed")
  func leavesFilesAlone() {
    let text = "@reviewer.md @docs/reviewer @./reviewer me@reviewer @Reviewer @nobody"
    #expect(TeammateMentions.linked(text, teammates: team) == text)
  }

  @Test("a handle inside inline code stays as typed, since markdown would show the link's source")
  func leavesCodeAlone() {
    #expect(
      TeammateMentions.linked("Run `@reviewer` then ask @reviewer", teammates: team)
        == "Run `@reviewer` then ask [PR Reviewer](argus://teammates/t-rev)")
  }

  @Test("with no teammates nothing changes")
  func noTeammates() {
    #expect(TeammateMentions.linked("@reviewer", teammates: [:]) == "@reviewer")
  }
}

@Suite("TeammateMentions, recorded")
struct TeammateMentionsRecordedTests {
  let team: [String: TeammateMentions.Target] = ["pr": .init(id: "t-rev", name: "PR Reviewer")]

  @Test("a recorded mention follows its teammate by id, under its current name")
  func followsRename() {
    let recorded = [RemoteMessageMention(handle: "reviewer", teammateId: "t-rev")]
    #expect(
      TeammateMentions.linked("@reviewer look", recorded: recorded, teammates: team).text
        == "[PR Reviewer](argus://teammates/t-rev) look")
  }

  @Test("a deleted teammate's handle stays as typed and is reported gone; unrecorded handles are left alone")
  func gone() {
    let recorded = [RemoteMessageMention(handle: "old", teammateId: "t-gone")]
    let result = TeammateMentions.linked("@old and @pr", recorded: recorded, teammates: team)
    #expect(result.text == "@old and @pr")
    #expect(result.gone == ["old"])
  }
}
