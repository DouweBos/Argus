import Foundation
import Testing

@testable import ArgusKit

@Suite("RemoteMessage author")
struct RemoteMessageAuthorTests {
  @Test("decodes who sent a message and the link to where they sent it")
  func decodes() throws {
    let json = """
      [{"id":"m1","role":"user","text_blocks":["fix it"],"tool_calls":[],
        "author":"Ada (Slack)","author_url":"https://acme.slack.com/archives/C1/p1"},
       {"id":"m2","role":"user","text_blocks":["hi"],"tool_calls":[],"author":"Sam"}]
      """
    let messages = try JSONDecoder().decode([RemoteMessage].self, from: Data(json.utf8))
    #expect(messages[0].author == "Ada (Slack)")
    #expect(messages[0].authorUrl == "https://acme.slack.com/archives/C1/p1")
    #expect(messages[1].authorUrl == nil)
  }

  @Test("decodes a queued message's source link")
  func queued() throws {
    let json = """
      {"id":"q1","text":"and this","author":"Linear","author_url":"https://linear.app/x/ENG-1#comment-c1","queued_at":1}
      """
    let queued = try JSONDecoder().decode(RemoteQueuedMessage.self, from: Data(json.utf8))
    #expect(queued.authorUrl == "https://linear.app/x/ENG-1#comment-c1")
  }
}
