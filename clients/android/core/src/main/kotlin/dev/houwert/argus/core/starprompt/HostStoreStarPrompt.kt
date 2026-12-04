package dev.houwert.argus.core.starprompt

import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.StarPromptAction
import dev.houwert.argus.kit.protocol.generated.StarPromptClient
import dev.houwert.argus.kit.protocol.generated.StarPromptResponse

// The one-time "Star Argus on GitHub" card. The host counts turns and keeps the answer,
// so answering here clears the card on every other client.

suspend fun HostStore.loadStarPrompt() {
  val backend = backend ?: return
  runCatching { backend.request(Methods.StarPromptGet, MethodsTypes.StarPromptGetParams()) }
    .getOrNull()?.let { _starPromptDue.value = it.due }
}

/** Null when the host couldn't be reached; the card stays up to try again. */
suspend fun HostStore.respondStarPrompt(action: StarPromptAction): StarPromptResponse? {
  val backend = backend ?: return null
  return try {
    backend.request(Methods.StarPromptRespond, MethodsTypes.StarPromptRespondParams(action, StarPromptClient.android))
      .also { _starPromptDue.value = it.state.due }
  } catch (e: Exception) {
    if (!HostStore.isQuiet(e)) hooks.errorReported(e, "star_prompt")
    null
  }
}
