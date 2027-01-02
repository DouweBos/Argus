package dev.houwert.argus.core.stores

import dev.houwert.argus.core.images.ChatImageFetcher
import dev.houwert.argus.kit.net.TransportException
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes

/** [ChatImageCache][dev.houwert.argus.core.images.ChatImageCache]'s link to the computer: a stopped chat is read from its project, a live one from its agent. */
internal class HostChatImageFetcher(private val host: HostStore) : ChatImageFetcher {
  override suspend fun chunk(agentKey: String, sha256: String, offset: Long): ChatImageFetcher.Chunk {
    val backend = host.backend ?: throw TransportException.NotReady()
    val stopped = HostStore.parseStoppedKey(agentKey)
    val params = MethodsTypes.AgentsChatImageParams(
      agentId = if (stopped == null) agentKey else null,
      repoRoot = stopped?.repoRoot,
      sha256 = sha256,
      offset = offset.takeIf { it > 0 },
    )
    val result = backend.request(Methods.AgentsChatImage, params)
    return ChatImageFetcher.Chunk(result.data, result.mediaType, result.bytes)
  }

  override suspend fun local(agentKey: String, path: String, offset: Long, version: String?): ChatImageFetcher.LocalChunk {
    val backend = host.backend ?: throw TransportException.NotReady()
    val stopped = HostStore.parseStoppedKey(agentKey)
    val params = MethodsTypes.AgentsLocalImageParams(
      agentId = if (stopped == null) agentKey else null,
      repoRoot = stopped?.repoRoot,
      path = path,
      offset = offset.takeIf { it > 0 },
      version = version,
    )
    val result = backend.request(Methods.AgentsLocalImage, params)
    return ChatImageFetcher.LocalChunk(result.data, result.mediaType, result.bytes, result.offset, result.version, result.unchanged == true)
  }

  override suspend fun byId(agentKey: String, imageId: String): ChatImageFetcher.Encoded {
    val backend = host.backend ?: throw TransportException.NotReady()
    val stopped = HostStore.parseStoppedKey(agentKey)
    return if (stopped != null) {
      backend.request(Methods.AgentsStoppedImage, MethodsTypes.AgentsStoppedImageParams(stopped.repoRoot, stopped.historyId, imageId))
        .let { ChatImageFetcher.Encoded(it.data, it.mediaType) }
    } else {
      backend.request(Methods.AgentsImage, MethodsTypes.AgentsImageParams(agentId = agentKey, imageId = imageId))
        .let { ChatImageFetcher.Encoded(it.data, it.mediaType) }
    }
  }
}
