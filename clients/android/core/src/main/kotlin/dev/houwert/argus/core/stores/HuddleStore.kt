package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.EmptyParams
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.kit.protocol.generated.HuddleRoomModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonObject

/**
 * Live huddle rooms, mirrored from `huddle:changed`: the host pushes the whole list on every
 * change. Rooms live in the host's memory only, so after a restart the list is empty.
 */
class HuddleStore(private val host: HostStore) {
  private val _rooms = MutableStateFlow(emptyList<HuddleRoomModel>())
  val rooms: StateFlow<List<HuddleRoomModel>> = _rooms.asStateFlow()
  private val _error = MutableStateFlow<String?>(null)
  val error: StateFlow<String?> = _error.asStateFlow()
  private val unsubscribe = host.observeIpc { channel, args, _ -> if (channel == CHANGED) rooms(args.firstOrNull())?.let { _rooms.value = it } }

  fun room(agentId: String): HuddleRoomModel? = _rooms.value.firstOrNull { it.agentId == agentId }

  /** On every (re)connect: a restarted host has none. */
  suspend fun load() {
    val backend = host.liveBackend ?: return
    runCatching { backend.request(Commands.HuddleList, EmptyParams()) }.onSuccess { _rooms.value = it }
  }

  /** Opens a room on [agentId]'s chat; null on success, else why not. */
  suspend fun start(agentId: String, hostLabel: String?, deviceKey: String? = null): String? {
    val backend = host.liveBackend ?: return "Argus isn't connected."
    return try {
      val readiness = backend.request(Commands.HuddleShareReadiness, EmptyParams())
      readiness.blocker?.let { return it.message }
      val room = backend.request(Commands.HuddleStart, CommandsTypes.HuddleStartParams(agentId, deviceKey, hostLabel))
      _rooms.update { rooms -> rooms.filterNot { it.id == room.id } + room }
      null
    } catch (e: Exception) {
      HostStore.describe(e)
    }
  }

  suspend fun stop(room: HuddleRoomModel) = act { it.request(Commands.HuddleStop, CommandsTypes.HuddleStopParams(room.id)) }

  suspend fun approve(room: HuddleRoomModel, guest: String) =
    act { it.request(Commands.HuddleApproveGuest, CommandsTypes.HuddleApproveGuestParams(room.id, guest)) }

  suspend fun deny(room: HuddleRoomModel, guest: String) =
    act { it.request(Commands.HuddleDenyGuest, CommandsTypes.HuddleDenyGuestParams(room.id, guest)) }

  suspend fun remove(room: HuddleRoomModel, guest: String) =
    act { it.request(Commands.HuddleRemoveGuest, CommandsTypes.HuddleRemoveGuestParams(room.id, guest)) }

  suspend fun say(room: HuddleRoomModel, text: String) {
    val trimmed = text.trim().takeIf { it.isNotEmpty() } ?: return
    act { it.request(Commands.HuddleSay, CommandsTypes.HuddleSayParams(room.id, trimmed)) }
  }

  fun dismissError() {
    _error.value = null
  }

  fun close() = unsubscribe()

  private suspend fun act(call: suspend (dev.houwert.argus.core.backend.HostBackend) -> Boolean) {
    val backend = host.liveBackend ?: return
    try {
      call(backend)
    } catch (e: Exception) {
      _error.value = HostStore.describe(e)
    }
  }

  companion object {
    const val CHANGED = "huddle:changed"

    /** `{ rooms: [...] }`, the payload of [CHANGED]; null when it isn't one. */
    fun rooms(arg: JsonElement?): List<HuddleRoomModel>? = runCatching {
      ProtocolJson.decode(ListSerializer(HuddleRoomModel.serializer()), arg?.jsonObject?.get("rooms"))
    }.getOrNull()
  }
}
