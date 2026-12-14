import ArgusCore
import Testing

@testable import ArgusUI

@Suite("Entity pill glyph")
struct EntityPillGlyphTests {
  private func glyph(_ link: String) throws -> EntityPillGlyph {
    try EntityPillGlyph(#require(EntityLink(string: link)))
  }

  private let issue = "argus://external/issue?url=https%3A%2F%2Fgithub.com%2Facme%2Fweb%2Fissues%2F31"

  @Test("an external issue leads with GitHub's open or closed octicon, or a symbol without a state")
  func externalIssue() throws {
    #expect(try glyph("\(issue)&state=open") == .octicon("octicon-issue-opened", .prOpen))
    #expect(try glyph("\(issue)&state=closed") == .octicon("octicon-issue-closed", .prMerged))
    #expect(try glyph(issue) == .symbol(EntityLink.Kind.externalIssue.symbol))
  }

  @Test("a pull request with a state leads with its octicon, one without with the symbol")
  func pullRequest() throws {
    #expect(try glyph("argus://pull-requests/acme/luma/482?state=merged") == .octicon("octicon-git-merge", .prMerged))
    #expect(try glyph("argus://pull-requests/acme/luma/482") == .symbol(Icon.pullRequest))
  }

  @Test("anything else leads with its kind's symbol")
  func symbol() throws {
    #expect(try glyph("argus://settings/keyboard") == .symbol(Icon.settings))
  }

  #if os(macOS)
    @Test("every octicon a pill names is in the catalog")
    func octiconsExist() {
      for name in ["octicon-issue-opened", "octicon-issue-closed", "octicon-git-merge"] {
        #expect(EntityPillGlyph.octiconImage(name) != nil, "\(name)")
      }
    }
  #endif
}
