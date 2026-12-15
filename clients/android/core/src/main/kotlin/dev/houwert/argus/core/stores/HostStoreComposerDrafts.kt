package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.ComposerDraft
import dev.houwert.argus.kit.protocol.generated.ComposerDraftClient
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElement
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImage
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImageEdits
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes

// An agent's unsent message, kept on the host so it follows the user between devices
// (spec/composites/shared-drafts.md). Each call throws, so the composer can tell a host too
// old for them (`HostStore.unsupportedMethod`) from one it can't reach; none is reported.

/** Who's writing: names the client in the host's telemetry. */
data class DraftWriter(val origin: String, val client: ComposerDraftClient)

private fun HostStore.live() = backend ?: throw HostStore.offlineError

suspend fun HostStore.getComposerDraft(agentId: String): ComposerDraft =
  live().request(Methods.AgentsDraftGet, MethodsTypes.AgentsDraftGetParams(agentId)).draft

suspend fun HostStore.setComposerDraftText(agentId: String, text: String, writer: DraftWriter): ComposerDraft =
  live().request(Methods.AgentsDraftSetText, MethodsTypes.AgentsDraftSetTextParams(agentId, text, writer.origin, writer.client)).draft

suspend fun HostStore.addComposerDraftImages(agentId: String, images: List<ComposerDraftImage>, writer: DraftWriter): ComposerDraft =
  live().request(Methods.AgentsDraftAddImages, MethodsTypes.AgentsDraftAddImagesParams(agentId, images, writer.origin, writer.client)).draft

suspend fun HostStore.removeComposerDraftImage(agentId: String, imageId: String, writer: DraftWriter): ComposerDraft =
  live().request(Methods.AgentsDraftRemoveImage, MethodsTypes.AgentsDraftRemoveImageParams(agentId, imageId, writer.origin, writer.client)).draft

suspend fun HostStore.setComposerDraftImageEdits(
  agentId: String,
  imageId: String,
  edits: ComposerDraftImageEdits?,
  writer: DraftWriter,
): ComposerDraft = live().request(
  Methods.AgentsDraftSetImageEdits,
  MethodsTypes.AgentsDraftSetImageEditsParams(agentId, imageId, edits, writer.origin, writer.client),
).draft

suspend fun HostStore.setComposerDraftElements(agentId: String, elements: List<ComposerDraftElement>, writer: DraftWriter): ComposerDraft =
  live().request(Methods.AgentsDraftSetElements, MethodsTypes.AgentsDraftSetElementsParams(agentId, elements, writer.origin, writer.client)).draft

/** Not for a send: the host clears the draft itself when it accepts the message. */
suspend fun HostStore.clearComposerDraft(agentId: String, writer: DraftWriter) {
  live().request(Methods.AgentsDraftClear, MethodsTypes.AgentsDraftClearParams(agentId, writer.origin, writer.client))
}
