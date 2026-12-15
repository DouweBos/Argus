package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.stores.MessageQuote
import dev.houwert.argus.core.stores.ResumeVia
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

// A stopped agent's tab: resume it in place, or start a new agent instead.

enum class StopAction { Resume, StartNew }

/** The field's placeholder while the agent is stopped; null while it's alive. */
val ComposerModel.stoppedPlaceholder: String?
  get() = stopNotice?.let { if (it.canResume) "Message to resume the agent" else "Agent is not running" }

/** The card's Resume. */
fun ComposerModel.resume() {
  scope.launch { resume(ResumeVia.Button) }
}

/** A fresh agent in this session takes the stopped one's place. */
fun ComposerModel.startNewAgent() {
  scope.launch {
    val agent = attempt(StopAction.StartNew) { host.replaceStoppedAgent(agentId) } ?: return@launch
    (onReplaced ?: onOpenAgent)?.invoke(agent)
  }
}

/** Sending to a stopped agent resumes it first; on failure the draft stays and the card says why. */
internal fun ComposerModel.resumeThenSend(body: String, attachments: suspend () -> List<RemoteImageAttachment>, shown: String?, quote: MessageQuote?) {
  scope.launch {
    val agent = resume(ResumeVia.Send) ?: return@launch
    // Resumed under a new id, the host clears that agent's draft, not this one's.
    clearComposer(sent = agent.agentId == agentId)
    clearLinks()
    clearQuote()
    // A resumed agent under a new id has a new transcript, so the quoted message isn't there.
    host.sendMessage(agent.agentId, body, attachments(), shown, quote?.takeIf { agent.agentId == agentId })
  }
}

private suspend fun ComposerModel.resume(via: ResumeVia): RemoteAgentStatus? {
  val agent = attempt(StopAction.Resume) { host.resumeAgent(agentId, via) } ?: return null
  // Only a forgotten agent, or an older computer's, comes back under a new id.
  if (agent.agentId != agentId) onOpenAgent?.invoke(agent)
  return agent
}

private suspend fun <T> ComposerModel.attempt(action: StopAction, work: suspend () -> T): T? {
  if (_stopAction.value != null) return null
  _stopAction.value = action
  _stopError.value = null
  return try {
    work()
  } catch (e: CancellationException) {
    throw e
  } catch (e: Exception) {
    _stopError.value = host.describe(e)
    null
  } finally {
    _stopAction.value = null
  }
}
