package dev.houwert.argus.core.teammates

import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.kit.util.Labels

/** A Slack, Linear or handoff thread as the message that started it, in the teammate's one conversation. */
data class ThreadAnchor(
  val threadId: String,
  val surface: TeammateThreadSurface,
  val text: String,
  val author: String?,
  val authorUrl: String?,
  val at: Double,
  val replyCount: Int,
  val lastReplyAt: Double?,
  val unread: Boolean,
) {
  /** The synthetic message's id; never a real message's. */
  val messageId: String get() = ThreadAnchors.PREFIX + threadId
}

object ThreadAnchors {
  const val PREFIX = "thread-anchor:"

  fun isAnchor(messageId: String): Boolean = messageId.startsWith(PREFIX)

  /** The side threads that show in the timeline, oldest first; earlier direct chats aren't anchored. */
  fun anchored(threads: List<TeammateThread>): List<ThreadAnchor> = threads
    .filter { !it.archived && it.main != true && it.surface != TeammateThreadSurface.direct }
    .mapNotNull { thread ->
      val anchor = thread.anchor ?: return@mapNotNull null
      ThreadAnchor(
        thread.id, thread.surface, anchor.text, anchor.author, anchor.authorUrl, anchor.at,
        replyCount = (thread.replyCount ?: 0L).toInt(),
        lastReplyAt = thread.lastMessageAt?.takeIf { (thread.replyCount ?: 0L) > 0 },
        unread = thread.unread == true,
      )
    }
    .sortedBy { it.at }

  /** A user-style message standing in for the anchor; the row renderer finds the anchor by its id. */
  fun message(anchor: ThreadAnchor): RemoteMessage = RemoteMessage(
    anchor.messageId, RemoteMessageRole.user, listOf(anchor.text), emptyList(),
    author = anchor.author, authorUrl = anchor.authorUrl, timestamp = anchor.at,
  )

  /**
   * [messages] with the anchors slotted in by time. While older history is still unloaded
   * ([complete] false), anchors older than the first loaded message wait for it.
   */
  fun merge(messages: List<RemoteMessage>, anchors: List<ThreadAnchor>, complete: Boolean): List<RemoteMessage> =
    TimelineMerge.byTime(messages, anchors.map(::message), complete)

  /** Under the anchor, Slack style: "3 replies · last reply 2m ago", or "Reply" before any. */
  fun replyLabel(anchor: ThreadAnchor, nowMillis: Double = System.currentTimeMillis().toDouble()): String =
    listOfNotNull(repliesLabel(anchor), lastReplyLabel(anchor, nowMillis)).joinToString(" · ")

  fun repliesLabel(anchor: ThreadAnchor): String = when (val count = anchor.replyCount) {
    in Int.MIN_VALUE..0 -> "Reply"
    1 -> "1 reply"
    else -> "$count replies"
  }

  fun lastReplyLabel(anchor: ThreadAnchor, nowMillis: Double = System.currentTimeMillis().toDouble()): String? {
    if (anchor.replyCount <= 0) return null
    return anchor.lastReplyAt?.let { "last reply ${Labels.timeAgo(it, nowMillis)}" }
  }
}
