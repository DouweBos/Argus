import ArgusCore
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

  @Test("with no teammates nothing changes")
  func noTeammates() {
    #expect(TeammateMentions.linked("@reviewer", teammates: [:]) == "@reviewer")
  }
}
