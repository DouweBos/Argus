package dev.houwert.argus.core.teammates

import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.TeammateThread

/** A reply the teammate posted into a thread's Slack thread, as Slack has it. */
data class SlackPostRef(
  val threadId: String,
  val ts: String,
  val text: String,
  val at: Double,
  val editedAt: Double?,
) {
  /** The synthetic message's id; never a real message's. */
  val messageId: String get() = SlackPosts.PREFIX + threadId + ":" + ts
}

object SlackPosts {
  const val PREFIX = "slack-post:"

  fun isPost(messageId: String): Boolean = messageId.startsWith(PREFIX)

  /** What the teammate posted to Slack in [thread], oldest first; none from older hosts. */
  fun of(thread: TeammateThread?): List<SlackPostRef> {
    val posts = thread?.slackPosts ?: return emptyList()
    return posts.map { SlackPostRef(thread.id, it.ts, it.text, it.at, it.editedAt) }.sortedBy { it.at }
  }

  /**
   * A system-role stand-in: it ends a turn rather than folding into its work log, so it sits right
   * after the reply it was posted from.
   */
  fun message(post: SlackPostRef): RemoteMessage =
    RemoteMessage(post.messageId, RemoteMessageRole.system, listOf(post.text), emptyList(), timestamp = post.at)

  fun merge(messages: List<RemoteMessage>, posts: List<SlackPostRef>, complete: Boolean): List<RemoteMessage> =
    TimelineMerge.byTime(messages, posts.map(::message), complete)
}

object TimelineMerge {
  /**
   * [messages] with [extras] (timestamped, oldest first) slotted in before the first later message.
   * While older history is still unloaded ([complete] false), extras older than the first loaded message wait for it.
   */
  fun byTime(messages: List<RemoteMessage>, extras: List<RemoteMessage>, complete: Boolean): List<RemoteMessage> {
    if (extras.isEmpty()) return messages
    val firstAt = messages.firstNotNullOfOrNull { it.timestamp }
    val shown = if (complete || firstAt == null) extras else extras.filter { (it.timestamp ?: 0.0) >= firstAt }
    val out = ArrayList<RemoteMessage>(messages.size + shown.size)
    var next = 0
    for (message in messages) {
      val at = message.timestamp
      if (at != null) {
        while (next < shown.size && (shown[next].timestamp ?: 0.0) < at) out += shown[next++]
      }
      out += message
    }
    while (next < shown.size) out += shown[next++]
    return out
  }
}
