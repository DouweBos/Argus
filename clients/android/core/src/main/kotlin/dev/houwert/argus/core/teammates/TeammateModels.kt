package dev.houwert.argus.core.teammates

import dev.houwert.argus.kit.protocol.generated.TeammateAvatar
import dev.houwert.argus.kit.protocol.generated.TeammateAvatarInitials
import dev.houwert.argus.kit.protocol.generated.TeammateAvatarSymbol
import dev.houwert.argus.kit.protocol.generated.TeammateSummary
import dev.houwert.argus.kit.protocol.generated.TeammateSymbol
import dev.houwert.argus.kit.protocol.generated.TeammateThread
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface

// The computed members the teammate screens read, on the generated types.

/** When either side last said something; older hosts only know when it was opened. */
val TeammateThread.lastActiveAt: Double get() = lastMessageAt ?: lastOpenedAt

/** What either side said last; older hosts only know the first message. */
val TeammateThread.lastSaid: String get() = lastMessage?.trim()?.takeIf { it.isNotEmpty() } ?: title.trim()

/** The teammate's one chat; older hosts don't mark it, so it's their newest app-started one. */
fun mainThread(threads: List<TeammateThread>): TeammateThread? {
  val live = threads.filter { !it.archived }
  return live.firstOrNull { it.main == true }
    ?: live.filter { it.surface == TeammateThreadSurface.direct }.maxByOrNull { it.createdAt }
}

/** Everything but the main chat: Slack, Linear and handoff threads, and earlier chats, newest message first. */
fun sideThreads(threads: List<TeammateThread>): List<TeammateThread> {
  val mainId = mainThread(threads)?.id
  return threads.filter { !it.archived && it.id != mainId }.sortedByDescending { it.lastActiveAt }
}

object TeammateText {
  /** Up to two letters: the first of the first two words, or the first two of a single word. */
  fun initials(name: String): String {
    val words = name.trim().split(Regex("[\\s_-]+")).filter { it.isNotEmpty() }
    val letters = when (words.size) {
      0 -> "?"
      1 -> words[0].take(2)
      else -> "${words[0].first()}${words[1].first()}"
    }
    return letters.uppercase()
  }

  /** The inbox row's second line: what it is doing, else the conversation touched last, else who it is. */
  fun preview(summary: TeammateSummary): String = when {
    summary.working == true -> "Working on a duty"
    !summary.latestThread?.lastSaid.isNullOrEmpty() -> summary.latestThread!!.lastSaid
    summary.teammate.tagline.isNotBlank() -> summary.teammate.tagline
    else -> "No conversations yet"
  }

  /** When it last did anything: a duty ran or someone said something to it. */
  fun lastActivityAt(summary: TeammateSummary): Double? =
    listOfNotNull(summary.lastRunAt, summary.latestThread?.lastActiveAt).maxOrNull()

  fun handle(handle: String): String = "@$handle"

  /** Under its name at the top of its conversation: what to type to reach it, and whether it's paused. */
  fun headerSubtitle(handle: String, enabled: Boolean): String = handle(handle) + if (enabled) "" else " · paused"

  /** Where a conversation came from; null for one started in Argus. */
  fun surfaceLabel(surface: TeammateThreadSurface): String? = when (surface) {
    TeammateThreadSurface.slack -> "Slack"
    TeammateThreadSurface.linear -> "Linear"
    TeammateThreadSurface.handoff -> "From a teammate"
    else -> null
  }
}

/** The symbol an avatar draws; null draws initials. */
val TeammateAvatar.symbol: TeammateSymbol? get() = (this as? TeammateAvatar.Symbol)?.value?.symbol

fun teammateAvatar(symbol: TeammateSymbol?): TeammateAvatar =
  if (symbol == null) TeammateAvatar.Initials(TeammateAvatarInitials("initials"))
  else TeammateAvatar.Symbol(TeammateAvatarSymbol("symbol", symbol))
