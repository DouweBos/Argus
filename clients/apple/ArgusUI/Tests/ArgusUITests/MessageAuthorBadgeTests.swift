import Foundation
import Testing

@testable import ArgusUI

@Suite("Message author badge")
struct MessageAuthorBadgeTests {
  @Test("links only to web pages")
  func links() {
    #expect(MessageAuthorBadge.link("https://acme.slack.com/archives/C1/p1") != nil)
    #expect(MessageAuthorBadge.link("http://linear.app/x/ENG-1") != nil)
    #expect(MessageAuthorBadge.link("javascript:alert(1)") == nil)
    #expect(MessageAuthorBadge.link("file:///etc/passwd") == nil)
    #expect(MessageAuthorBadge.link("") == nil)
    #expect(MessageAuthorBadge.link(nil) == nil)
  }

  @Test("names where a link points without keeping it")
  func kinds() {
    let kind = { (s: String) in MessageSourceKind(url: URL(string: s)!) }
    #expect(kind("https://acme.slack.com/archives/C1/p1") == .slack)
    #expect(kind("https://linear.app/acme/issue/ENG-1#comment-1") == .linear)
    #expect(kind("https://notslack.com/x") == .other)
    #expect(kind("https://example.com") == .other)
  }
}
