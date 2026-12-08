package dev.houwert.argus.core.stores

import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.teammates.SlackPostRef
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes

// Changing what a teammate posted to Slack. Each returns the host's sentence on failure (Slack's refusal,
// ready to show) and null once it's done; both copies stay as they were when it fails.

suspend fun TeammatesStore.editSlackPost(teammateId: String, post: SlackPostRef, text: String): String? = changeSlackPost(teammateId) {
  it.request(Methods.TeammatesEditSlackPost, MethodsTypes.TeammatesEditSlackPostParams(post.threadId, post.ts, text))
}

suspend fun TeammatesStore.deleteSlackPost(teammateId: String, post: SlackPostRef): String? = changeSlackPost(teammateId) {
  it.request(Methods.TeammatesDeleteSlackPost, MethodsTypes.TeammatesDeleteSlackPostParams(post.threadId, post.ts))
}

private suspend fun TeammatesStore.changeSlackPost(
  teammateId: String,
  call: suspend (HostBackend) -> Unit,
): String? {
  val backend = host.backend ?: return HostStore.describe(HostStore.offlineError)
  return try {
    call(backend)
    loadThreads(teammateId)
    null
  } catch (e: Exception) {
    HostStore.describe(e)
  }
}
