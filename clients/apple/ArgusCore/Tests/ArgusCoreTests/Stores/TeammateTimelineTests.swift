import ArgusCore
import ArgusKit
import Foundation
import Testing

@Suite("Teammate timeline")
struct TeammateTimelineTests {
  private typealias Thread = ArgusProtocol.TeammateThread

  private static func thread(
    _ id: String, surface: ArgusProtocol.TeammateThreadSurface = .slack, main: Bool? = nil,
    anchorAt: Double? = 100, replies: Int? = nil, lastMessageAt: Double? = nil, unread: Bool? = nil,
    archived: Bool = false
  ) -> Thread {
    Thread(
      id: id, teammateId: "t", surface: surface, title: id, agentId: "a-\(id)", createdAt: 0, lastOpenedAt: 0,
      lastMessageAt: lastMessageAt, archived: archived, main: main,
      anchor: anchorAt.map { .init(text: "hi \(id)", author: "Ana", at: $0) }, replyCount: replies, unread: unread)
  }

  private static func message(_ id: String, at: Double?) -> RemoteMessage {
    RemoteMessage(id: id, role: .assistant, textBlocks: [id], timestamp: at)
  }

  @Test("only started, live, non-direct side threads are anchored")
  func anchoredFilter() {
    let threads = [
      Self.thread("main", surface: .direct, main: true),
      Self.thread("earlier", surface: .direct),
      Self.thread("slack"),
      Self.thread("linear", surface: .linear),
      Self.thread("silent", anchorAt: nil),
      Self.thread("gone", archived: true),
    ]
    #expect(TeammateTimeline.anchored(threads, mainId: "main").map(\.id) == ["slack", "linear"])
  }

  @Test("an anchor message carries its thread and is a user message by its author")
  func anchorMessage() throws {
    let message = try #require(
      TeammateTimeline.message(
        for: Self.thread("s", replies: 2, lastMessageAt: 500, unread: true), openThreadId: "s"))
    #expect(message.id == TeammateTimeline.anchorId("s"))
    #expect(message.role == .user)
    #expect(message.author == "Ana")
    #expect(message.timestamp == 100)
    #expect(
      message.threadAnchor
        == RemoteMessageThreadAnchor(
          threadId: "s", surface: .slack, replyCount: 2, lastReplyAt: 500, unread: true, open: true))
  }

  @Test("no replies means no last reply time")
  func noReplies() {
    let message = TeammateTimeline.message(for: Self.thread("s", replies: 0, lastMessageAt: 500))
    #expect(message?.threadAnchor?.lastReplyAt == nil)
  }

  @Test("anchors land among messages by time")
  func mergesByTime() {
    let messages = [Self.message("m1", at: 10), Self.message("m2", at: 30), Self.message("m3", at: 50)]
    let anchors = [Self.message("b", at: 40), Self.message("a", at: 20), Self.message("c", at: 90)]
    let merged = TeammateTimeline.merge(messages, anchors: anchors, hasOlder: false)
    #expect(merged.map(\.id) == ["m1", "a", "m2", "b", "m3", "c"])
  }

  @Test("an empty chat is all anchors, oldest first")
  func emptyChat() {
    let anchors = [Self.message("b", at: 40), Self.message("a", at: 20)]
    #expect(TeammateTimeline.merge([], anchors: anchors, hasOlder: false).map(\.id) == ["a", "b"])
  }

  @Test("anchors older than the loaded page wait for older history")
  func waitsForOlder() {
    let messages = [Self.message("m1", at: 30)]
    let anchors = [Self.message("old", at: 10), Self.message("new", at: 40)]
    #expect(TeammateTimeline.merge(messages, anchors: anchors, hasOlder: true).map(\.id) == ["m1", "new"])
    #expect(TeammateTimeline.merge(messages, anchors: anchors, hasOlder: false).map(\.id) == ["old", "m1", "new"])
  }

  @Test("untimed messages keep their place")
  func untimed() {
    let messages = [Self.message("m1", at: 10), Self.message("sending", at: nil)]
    let anchors = [Self.message("a", at: 20)]
    #expect(TeammateTimeline.merge(messages, anchors: anchors, hasOlder: false).map(\.id) == ["m1", "sending", "a"])
  }

  @Test("the reply label reads like Slack's")
  func replyLabel() {
    let now = Date(timeIntervalSince1970: 1_000)
    func label(_ count: Int, _ last: Double?) -> String {
      TeammateTimeline.replyLabel(
        RemoteMessageThreadAnchor(threadId: "s", surface: .slack, replyCount: count, lastReplyAt: last), now: now)
    }
    #expect(label(0, nil) == "View thread")
    #expect(label(1, 880_000) == "1 reply · last reply 2m ago")
    #expect(label(4, 999_000) == "4 replies · last reply just now")
    #expect(label(3, nil) == "3 replies")
  }

  @Test("a thread's Slack replies become user-role messages carrying their post, after the reply they follow")
  func slackPosts() {
    var thread = Self.thread("s")
    thread.slackPosts = [.init(ts: "1.1", text: "Rerun is green.", at: 40, editedAt: 55)]
    let posts = TeammateTimeline.slackPostMessages(for: thread)
    #expect(posts.map(\.id) == [TeammateTimeline.slackPostId("1.1")])
    #expect(posts.first?.role == .user)
    #expect(posts.first?.slackPost == RemoteMessageSlackPost(threadId: "s", ts: "1.1", editedAt: 55))
    let transcript = [Self.message("reply", at: 39), Self.message("next", at: 60)]
    #expect(
      TeammateTimeline.merge(transcript, anchors: posts, hasOlder: false).map(\.id)
        == ["reply", TeammateTimeline.slackPostId("1.1"), "next"])
  }

  @Test("a thread from an older host has no Slack replies")
  func noSlackPosts() {
    #expect(TeammateTimeline.slackPostMessages(for: Self.thread("s")).isEmpty)
  }
}
