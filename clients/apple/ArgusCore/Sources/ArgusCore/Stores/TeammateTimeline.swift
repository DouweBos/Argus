import ArgusKit
import Foundation

/// A teammate's one conversation the way Slack draws a channel: each Slack,
/// Linear or handoff thread sits in it as the message that started it, with
/// its replies a tap away.
public enum TeammateTimeline {
  public typealias Thread = ArgusProtocol.TeammateThread

  /// The stand-in message's id for a thread.
  public static func anchorId(_ threadId: String) -> String { "thread-anchor:\(threadId)" }

  /// Threads that hang in the conversation: not the chat itself, not an earlier direct chat, and started by someone.
  public static func anchored(_ threads: [Thread], mainId: String?) -> [Thread] {
    threads.filter {
      !$0.archived && $0.main != true && $0.id != mainId && $0.surface != .direct && $0.anchor != nil
    }
  }

  /// The message a thread hangs under, as a user message from whoever started it.
  public static func message(for thread: Thread, openThreadId: String? = nil) -> RemoteMessage? {
    guard let anchor = thread.anchor else { return nil }
    let replies = thread.replyCount ?? 0
    return RemoteMessage(
      id: anchorId(thread.id), role: .user, textBlocks: [anchor.text], author: anchor.author,
      authorUrl: anchor.authorUrl, timestamp: anchor.at,
      threadAnchor: RemoteMessageThreadAnchor(
        threadId: thread.id, surface: thread.surface, replyCount: replies,
        lastReplyAt: replies > 0 ? thread.lastMessageAt : nil, unread: thread.unread == true,
        open: thread.id == openThreadId))
  }

  /// The stand-in message's id for a reply posted to Slack.
  public static func slackPostId(_ ts: String) -> String { "slack-post:\(ts)" }

  /// The replies a teammate posted into a thread's Slack thread, as messages from it.
  /// A user-role message, so a turn's own final reply stays its final reply.
  public static func slackPostMessages(for thread: Thread) -> [RemoteMessage] {
    (thread.slackPosts ?? []).map { post in
      RemoteMessage(
        id: slackPostId(post.ts), role: .user, textBlocks: [post.text], timestamp: post.at,
        slackPost: RemoteMessageSlackPost(threadId: thread.id, ts: post.ts, editedAt: post.editedAt))
    }
  }

  /// `anchors` placed among `messages` by time. While older history is still
  /// on the host, anchors from before the oldest loaded message wait for it.
  public static func merge(_ messages: [RemoteMessage], anchors: [RemoteMessage], hasOlder: Bool) -> [RemoteMessage] {
    guard !anchors.isEmpty else { return messages }
    var pending = anchors.sorted { ($0.timestamp ?? 0) < ($1.timestamp ?? 0) }
    if hasOlder, let oldest = messages.lazy.compactMap(\.timestamp).first {
      pending.removeAll { ($0.timestamp ?? 0) < oldest }
    }
    var merged: [RemoteMessage] = []
    merged.reserveCapacity(messages.count + pending.count)
    var next = 0
    for message in messages {
      // Untimed messages (an optimistic send) keep their place; anchors wait for a timed one.
      if let at = message.timestamp {
        while next < pending.count, (pending[next].timestamp ?? 0) <= at {
          merged.append(pending[next])
          next += 1
        }
      }
      merged.append(message)
    }
    merged.append(contentsOf: pending[next...])
    return merged
  }

  /// Under an anchor, as Slack words it: "3 replies · last reply 2m ago".
  public static func replyLabel(_ anchor: RemoteMessageThreadAnchor, now: Date = Date()) -> String {
    let parts = replyParts(anchor, now: now)
    return parts.last.map { "\(parts.count) · \($0)" } ?? parts.count
  }

  /// The reply label's two halves, drawn in different weights: "3 replies" and "last reply 2m ago".
  public static func replyParts(_ anchor: RemoteMessageThreadAnchor, now: Date = Date()) -> (count: String, last: String?) {
    guard anchor.replyCount > 0 else { return ("View thread", nil) }
    let count = anchor.replyCount == 1 ? "1 reply" : "\(anchor.replyCount) replies"
    return (count, anchor.lastReplyAt.map { "last reply \(Labels.timeAgo($0, now: now))" })
  }
}

extension TeammatesStore {
  /// What a thread's chat shows of the replies its teammate posted to Slack.
  public func slackPostMessages(teammateId: String, threadId: String) -> [RemoteMessage] {
    let editor = slackPosts
    return (thread(teammateId: teammateId, threadId: threadId).map(TeammateTimeline.slackPostMessages) ?? []).map {
      var message = $0
      if let post = message.slackPost {
        message.slackPost?.editing = editor.isEditing(post)
        message.slackPost?.error = editor.errorMessage(for: post)
      }
      return message
    }
  }

  /// The stand-in messages for a teammate's anchored threads; `openThreadId` is the one open beside the chat.
  public func anchorMessages(teammateId: String, openThreadId: String? = nil) -> [RemoteMessage] {
    TeammateTimeline.anchored(threadsById[teammateId] ?? [], mainId: mainThread(teammateId: teammateId)?.id)
      .compactMap { TeammateTimeline.message(for: $0, openThreadId: openThreadId) }
  }
}
