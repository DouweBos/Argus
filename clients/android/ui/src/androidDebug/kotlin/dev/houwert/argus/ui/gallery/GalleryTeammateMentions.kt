package dev.houwert.argus.ui.gallery

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.teammates.teammateAvatar
import dev.houwert.argus.core.transcript.TeammateMentions
import dev.houwert.argus.kit.protocol.generated.AutomationGuardrails
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteMessageNote
import dev.houwert.argus.kit.protocol.generated.RemoteMessageNoteKind
import dev.houwert.argus.kit.protocol.generated.RemoteMessageRole
import dev.houwert.argus.kit.protocol.generated.RemoteMessageTeammate
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.RemoteToolCallStatus
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlock
import dev.houwert.argus.kit.protocol.generated.RemoteToolResultBlockText
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateColor
import dev.houwert.argus.kit.protocol.generated.TeammateScope
import dev.houwert.argus.kit.util.ToolCallSummary
import dev.houwert.argus.ui.composer.MentionPicker
import dev.houwert.argus.ui.composer.PhoneMentionList
import dev.houwert.argus.ui.transcript.LocalMentionableTeammates
import dev.houwert.argus.ui.transcript.LocalOpenEntityLink
import dev.houwert.argus.ui.transcript.LocalTranscript
import dev.houwert.argus.ui.transcript.TranscriptEnvironment
import dev.houwert.argus.ui.transcript.TranscriptMessageView
import kotlinx.serialization.json.JsonPrimitive

/** The teammate-mention stories' ids, the Mac's and the iPhone's; each is its own story when the gallery opens on it. */
internal val TEAMMATE_MENTION_STORIES = listOf("composer/mention-picker/teammates", "transcript/teammate-mentions")

/** spec/composites/teammate-mentions.md: the picker with teammates over files, and mentions in a chat. */
private object TeammateMentionFixtures {
  private val guardrails = AutomationGuardrails(0.7, 1.0, 20.0, 5.0, 30.0, emptyList(), false, false, false)

  private fun teammate(id: String, handle: String, name: String, color: TeammateColor, enabled: Boolean = true) = Teammate(
    id, name, handle, "", color, teammateAvatar(null), enabled = enabled, scope = TeammateScope(emptyList()), sourceIds = emptyList(),
    guardrails = guardrails, createdAt = 0.0, updatedAt = 0.0,
  )

  val team = listOf(
    teammate("t-rev", "reviewer", "PR Reviewer", TeammateColor.purple),
    teammate("t-notes", "release-notes", "Release Notes Writer", TeammateColor.green, enabled = false),
    teammate("t-ci", "ci-fixer", "CI Fixer", TeammateColor.blue),
    teammate("t-standup", "standup", "Standup Prep", TeammateColor.orange),
    teammate("t-triage", "triage", "Issue Triage", TeammateColor.pink),
  )

  val targets: Map<String, TeammateMentions.Target> = team.associate { it.handle to TeammateMentions.Target(it.id, it.name) }

  val files = listOf(
    "README.md", "src/review/queue.ts", "src/ci/retry.ts", "src/ci/simulator.ts", "docs/releases.md",
    "clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/MentionPicker.swift", "scripts/prepare-release.mjs",
  )

  private val t0 = System.currentTimeMillis() - 600_000.0

  private fun user(id: String, at: Int, text: String, mentioned: List<RemoteMessageTeammate>) =
    RemoteMessage(id, RemoteMessageRole.user, listOf(text), emptyList(), teammates = mentioned, timestamp = t0 + at * 60_000)

  private fun assistant(id: String, at: Int, text: List<String> = emptyList(), calls: List<RemoteToolCall> = emptyList()) =
    RemoteMessage(id, RemoteMessageRole.assistant, text, calls, timestamp = t0 + at * 60_000)

  const val ASK = "tm-ask"

  val chat = listOf(
    user("tm0", 1, "@ci-fixer is the iOS timeout on main the flaky one? Check @src/ci/simulator.ts too.", listOf(RemoteMessageTeammate("ci-fixer", "t-ci"))),
    assistant(
      "tm1", 2,
      calls = listOf(
        RemoteToolCall(
          ASK, ToolCallSummary.ASK_TEAMMATE,
          mapOf(
            "handle" to JsonPrimitive("ci-fixer"),
            "message" to JsonPrimitive("Is the iOS job timing out on main the known flaky simulator boot, or something new?"),
          ),
          listOf(
            RemoteToolResultBlock.Text(
              RemoteToolResultBlockText(
                "text",
                "It's the stale simulator lock again: the boot waits on it. Clearing it in the job fixes the timeout.\n\n" +
                  "[Conversation with @ci-fixer](argus://teammates/t-ci/threads/th-ci)",
              ),
            ),
          ),
          status = RemoteToolCallStatus.done,
        ),
      ),
    ),
    assistant("tm2", 3, listOf("CI Fixer says it's the known one: a stale simulator lock. Clearing it in the job fixes the timeout.")),
    user("tm3", 5, "@reviewer can you look at the PR once it's green?", listOf(RemoteMessageTeammate("reviewer", "t-rev"))),
    RemoteMessage(
      "tm4", RemoteMessageRole.system, listOf("Sent to @reviewer"), emptyList(),
      note = RemoteMessageNote(route = "/teammates/t-rev/threads/th-rev?message=tm3", kind = RemoteMessageNoteKind.info), timestamp = t0 + 5 * 60_000,
    ),
    // Its teammate has since been deleted: the handle stays plain text, never a file link.
    user("tm5", 7, "@old-bot what did you make of last week's flaky runs?", listOf(RemoteMessageTeammate("old-bot", "t-gone"))),
  )
}

/** `composer/mention-picker/teammates`: "re" matches teammates (one paused) above the files. */
@Composable
internal fun TeammateMentionPickerStory() {
  Story("Mention picker with teammates") {
    val items = remember {
      MentionPicker.search(TeammateMentionFixtures.files, MentionPicker.directories(TeammateMentionFixtures.files), "re", TeammateMentionFixtures.team)
    }
    PhoneMentionList(MentionPicker.header(MentionPicker.Context("re", 0), items), items) {}
  }
}

/** `transcript/teammate-mentions`: pills, a hand-off with its conversation link, a "Sent to" note and a deleted teammate. */
@Composable
internal fun TeammateMentionsTranscriptStory() {
  val host = rememberGalleryHost()
  val scope = rememberCoroutineScope()
  // The hand-off opened, so its link to the conversation shows.
  val env = remember(host) {
    TranscriptEnvironment(host, "gallery-agent", toolExpansion = mutableStateMapOf(TeammateMentionFixtures.ASK to true), scope = scope)
  }
  Story("Teammate mentions") {
    CompositionLocalProvider(
      LocalTranscript provides env,
      LocalMentionableTeammates provides TeammateMentionFixtures.targets,
      LocalOpenEntityLink provides {},
    ) {
      Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        for (message in TeammateMentionFixtures.chat) TranscriptMessageView(message)
      }
    }
  }
}
