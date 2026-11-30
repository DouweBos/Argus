package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.EventsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatusStatus
import kotlinx.coroutines.flow.update

/** A reply block still being written, streamed by `agent.draft`; never part of the transcript. */
data class StreamingDraft(val id: String, val kind: Kind, val text: String) {
  enum class Kind { Text, Thinking }

  companion object {
    /**
     * [delta]'s text goes after the first `offset` UTF-16 units of the block held under the same id.
     * A new id starts at 0; anything that doesn't line up drops the draft until the next block.
     */
    fun applying(held: StreamingDraft?, delta: EventsTypes.AgentDraftPayloadDraft?): StreamingDraft? {
      delta ?: return null
      val kind = if (delta.kind == EventsTypes.AgentDraftPayloadDraftKind.thinking) Kind.Thinking else Kind.Text
      if (held?.id != delta.id) return if (delta.offset == 0L) StreamingDraft(delta.id, kind, delta.text) else null
      if (delta.offset < 0 || delta.offset > held.text.length) return null
      return StreamingDraft(delta.id, kind, held.text.substring(0, delta.offset.toInt()) + delta.text)
    }
  }
}

internal fun HostStore.receiveDraft(payload: EventsTypes.AgentDraftPayload) {
  val key = payload.agentId
  val next = StreamingDraft.applying(_draftsByAgent.value[key], payload.draft)
  if (next != _draftsByAgent.value[key]) _draftsByAgent.update { it.with(key, next) }
}

/** A draft only lives while its agent runs; the host's closing null can be lost with the connection. */
internal fun HostStore.dropSettledDrafts(statuses: Collection<RemoteAgentStatus>) {
  val settled = statuses.filter { it.status != RemoteAgentStatusStatus.running && it.agentId in _draftsByAgent.value }
  if (settled.isNotEmpty()) _draftsByAgent.update { it - settled.map { s -> s.agentId }.toSet() }
}

internal fun HostStore.dropDraft(agentId: String) {
  if (agentId in _draftsByAgent.value) _draftsByAgent.update { it - agentId }
}
