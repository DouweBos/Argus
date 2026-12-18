package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.OpenedAssistant
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.update

// The Argus assistant: one ongoing chat, opened on whichever device asks.

/** The chat's agent, started or woken; null when the host can't. Opens already on their way are shared. */
suspend fun HostStore.openAssistant(surface: AssistantSurface): OpenedAssistant? {
  assistantOpening?.let { return it.await() }
  val opening = scope.async { requestAssistantOpen(surface) }
  assistantOpening = opening
  return try {
    opening.await()
  } finally {
    if (assistantOpening === opening) assistantOpening = null
  }
}

private suspend fun HostStore.requestAssistantOpen(surface: AssistantSurface): OpenedAssistant? {
  val backend = backend ?: return null
  _assistantOpenError.value = null
  return try {
    val opened = backend.request(Methods.AssistantOpen, MethodsTypes.AssistantOpenParams(assistantClient, surface))
    _assistant.value = opened
    loadAssistantChanges()
    opened
  } catch (e: Exception) {
    // The chat's own banner says why, with Try again; not the app's banner too.
    if (!HostStore.isQuiet(e)) {
      _assistantOpenError.value = HostStore.describe(e)
      hooks.errorReported(e, "assistant")
    }
    null
  }
}

/** Leaves the chat for a fresh one. */
suspend fun HostStore.resetAssistant() {
  val backend = backend ?: return
  try {
    _assistant.value = backend.request(Methods.AssistantReset, MethodsTypes.AssistantResetParams(assistantClient))
    _assistantChanges.value = emptyMap()
  } catch (e: Exception) {
    report(e, "assistant")
  }
}

suspend fun HostStore.loadAssistantChanges() {
  val backend = backend ?: return
  val result = runCatching { backend.request(Methods.AssistantChanges, MethodsTypes.AssistantChangesParams()) }.getOrNull() ?: return
  _assistantChanges.value = result.changes.reversed().associateBy { it.id }
}

/** Loads the change list for a card outside the assistant's chat (a project agent's), once per change id. */
suspend fun HostStore.ensureAssistantChange(id: String) {
  if (_assistantChanges.value[id] != null || !assistantChangesAskedFor.add(id)) return
  loadAssistantChanges()
}

/** Puts back what one change replaced. */
suspend fun HostStore.undoAssistantChange(id: String) {
  val backend = backend ?: return
  if (id in _assistantUndoing.value) return
  _assistantUndoing.update { it + id }
  try {
    val result = backend.request(Methods.AssistantUndo, MethodsTypes.AssistantUndoParams(id))
    _assistantChanges.update { it + (id to result.change) }
  } catch (e: Exception) {
    report(e, "assistant")
  } finally {
    _assistantUndoing.update { it - id }
  }
}

/** Starts a follow's one-off look back; the returned change carries its run. Again returns the same run. */
suspend fun HostStore.catchUpAssistantChange(id: String) {
  val backend = backend ?: return
  if (id in _assistantCatchingUp.value) return
  _assistantCatchingUp.update { it + id }
  try {
    val result = backend.request(Methods.AssistantCatchUp, MethodsTypes.AssistantCatchUpParams(id))
    _assistantChanges.update { it + (id to result.change) }
  } catch (e: Exception) {
    report(e, "assistant")
  } finally {
    _assistantCatchingUp.update { it - id }
  }
}
