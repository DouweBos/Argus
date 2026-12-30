package dev.houwert.argus.kit.net

import dev.houwert.argus.kit.json.stringValue
import dev.houwert.argus.kit.protocol.ClientFeatures
import dev.houwert.argus.kit.protocol.EmptyParams
import dev.houwert.argus.kit.protocol.ProtocolJson
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.RequestEnvelope
import dev.houwert.argus.kit.protocol.ResponseEnvelope
import dev.houwert.argus.kit.protocol.ServerFrame
import dev.houwert.argus.kit.protocol.SubscribeEnvelope
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull

/**
 * The desktop app's channel to the host it supervises: the host's UI socket
 * (`$ARGUS_HOME/host.sock`, a named pipe on Windows). No Noise and no pairing — owning
 * the socket is the authentication — but the gateway's envelopes and frame tags, so
 * everything above this is shared with the phone. The connection is the console: every tier.
 *
 * Frames are length-prefixed (u32 big-endian). Reconnects on its own: the supervisor
 * restarts a crashed host and the UI should simply come back.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class LocalTransport(
  val path: String,
  private val connector: (String) -> LocalConnection = LocalSockets::connect,
  /** Declared on every connection, before anything else is sent. */
  private val features: List<String> = ClientFeatures.ALL,
) {
  private val serial = Dispatchers.IO.limitedParallelism(1)
  private val scope = CoroutineScope(SupervisorJob() + serial)

  private val _state = MutableStateFlow(Transport.State.Offline)
  val state: StateFlow<Transport.State> = _state
  private val _events = MutableSharedFlow<Transport.Event>(extraBufferCapacity = 1024)
  val events: SharedFlow<Transport.Event> = _events

  private var connection: LocalConnection? = null
  private var reader: Job? = null
  private var closedByUs = false
  private var backoff = INITIAL_BACKOFF
  /** Bumped per connection so a dead one's frames and hang-up are ignored. */
  private var generation = 0
  private var sendSeq = 0
  private var recvSeq = -1
  private val pending = HashMap<String, CompletableDeferred<ResponseEnvelope>>()
  private var hostVersion: String? = null
  private var hostVersionAsked = false

  /** Begin connecting; [events] live across reconnects. */
  fun start() {
    scope.launch {
      closedByUs = false
      open()
    }
  }

  suspend fun disconnect() = withContext(serial) {
    closedByUs = true
    generation++
    drop()
    setState(Transport.State.Offline)
  }

  fun close() {
    closedByUs = true
    runCatching { connection?.close() }
    scope.cancel()
  }

  private fun setState(s: Transport.State) {
    if (_state.value == s) return
    _state.value = s
    _events.tryEmit(Transport.Event.StateChanged(s))
  }

  private fun drop() {
    reader?.cancel()
    reader = null
    runCatching { connection?.close() }
    connection = null
    hostVersion = null
    hostVersionAsked = false
    sendSeq = 0
    recvSeq = -1
    pending.values.forEach { it.completeExceptionally(TransportException.NotReady()) }
    pending.clear()
  }

  private fun open() {
    if (closedByUs) return
    val current = ++generation
    setState(Transport.State.Connecting)
    val conn = try {
      connector(path)
    } catch (e: Exception) {
      lost(current)
      return
    }
    connection = conn
    backoff = INITIAL_BACKOFF
    if (features.isNotEmpty()) emit(ClientFeatures.request(sendSeq++, features))
    // A failed write already counted this connection as lost.
    if (connection !== conn) return
    setState(Transport.State.Ready)
    reader = scope.launch(Dispatchers.IO) { readLoop(conn, current) }
  }

  /** Blocking reads off the serial dispatcher; each whole frame hops back onto it. */
  private suspend fun readLoop(conn: LocalConnection, current: Int) {
    val frames = LocalFrameReader()
    val buffer = ByteBuffer.allocate(1 shl 16)
    try {
      while (true) {
        buffer.clear()
        conn.read(buffer)
        buffer.flip()
        val bytes = ByteArray(buffer.remaining()).also { buffer.get(it) }
        val complete = frames.feed(bytes)
        if (complete.isNotEmpty()) withContext(serial) { if (current == generation) complete.forEach(::handle) }
      }
    } catch (e: Exception) {
      if (e is kotlinx.coroutines.CancellationException) throw e
      withContext(serial) { lost(current) }
    }
  }

  private fun lost(current: Int) {
    if (current != generation || closedByUs) return
    drop()
    setState(Transport.State.Offline)
    val wait = backoff
    backoff = minOf(backoff * 2, MAX_BACKOFF)
    scope.launch {
      delay(wait)
      if (current == generation && connection == null) open()
    }
  }

  private fun handle(frame: ByteArray) {
    if (frame.isEmpty()) return
    val body = frame.copyOfRange(1, frame.size)
    when (frame[0]) {
      TAG_MEDIA -> _events.tryEmit(Transport.Event.Media(body))
      TAG_JSON -> when (val decoded = runCatching { ProtocolJson.decodeFrame(body.decodeToString()) }.getOrNull()) {
        is ServerFrame.Response -> {
          if (decoded.envelope.seq <= recvSeq) return
          recvSeq = decoded.envelope.seq
          pending.remove(decoded.envelope.id)?.complete(decoded.envelope)
        }
        is ServerFrame.Event -> {
          if (decoded.envelope.seq <= recvSeq) return
          recvSeq = decoded.envelope.seq
          _events.tryEmit(Transport.Event.Message(decoded.envelope))
        }
        ServerFrame.Unknown, null -> Unit
      }
    }
  }

  /** Written in numbering order: the host drops a frame whose `seq` is behind the last it read. */
  private fun emit(json: String) {
    val conn = connection ?: return
    try {
      conn.write(ByteBuffer.wrap(encodeLocalFrame(TAG_JSON, json.encodeToByteArray())))
    } catch (e: Exception) {
      lost(generation)
    }
  }

  suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P, timeout: Duration = REQUEST_TIMEOUT): R {
    val response = exchange(command.name, ProtocolJson.encode(command.params, params), timeout)
    return ProtocolJson.decode(command.result, response.ok ?: JsonNull)
  }

  /** By wire name: the local-only `ui.*` methods have no generated type. */
  suspend fun <R> request(name: String, params: JsonElement, result: KSerializer<R>, timeout: Duration = REQUEST_TIMEOUT): R {
    val response = exchange(name, params, timeout)
    return ProtocolJson.decode(result, response.ok ?: JsonNull)
  }

  suspend fun <P, R> sequencedRequest(command: RemoteCommand<P, R>, params: P): Pair<R, Int> {
    val response = exchange(command.name, ProtocolJson.encode(command.params, params), REQUEST_TIMEOUT)
    return ProtocolJson.decode(command.result, response.ok ?: JsonNull) to response.seq
  }

  private suspend fun exchange(method: String, params: JsonElement, timeout: Duration): ResponseEnvelope {
    val deferred = CompletableDeferred<ResponseEnvelope>()
    val id = withContext(serial) {
      if (connection == null) throw TransportException.NotReady()
      val id = "r$sendSeq"
      val envelope = RequestEnvelope(seq = sendSeq, id = id, method = method, params = params)
      sendSeq++
      pending[id] = deferred
      emit(ProtocolJson.json.encodeToString(RequestEnvelope.serializer(), envelope))
      id
    }
    val response = try {
      withTimeout(timeoutFor(method, timeout)) { deferred.await() }
    } catch (e: TimeoutCancellationException) {
      throw TransportException.TimedOut()
    } finally {
      withContext(serial) { pending.remove(id) }
    }
    val error = response.error ?: return response
    val unsupported = error.unsupportedMethod ?: throw TransportException.Gateway(error)
    throw TransportException.Unsupported(unsupported, knownHostVersion())
  }

  private suspend fun knownHostVersion(): String? {
    if (hostVersionAsked) return hostVersion
    hostVersionAsked = true
    hostVersion = runCatching {
      exchange(Transport.VERSION_COMMAND, ProtocolJson.encode(EmptyParams.serializer(), EmptyParams()), REQUEST_TIMEOUT)
        .ok.stringValue
    }.getOrNull()
    return hostVersion
  }

  suspend fun subscribe(agentId: String, on: Boolean) = withContext(serial) {
    if (connection == null) return@withContext
    val envelope = SubscribeEnvelope(seq = sendSeq, action = if (on) "subscribe" else "unsubscribe", agentId = agentId)
    sendSeq++
    emit(ProtocolJson.json.encodeToString(SubscribeEnvelope.serializer(), envelope))
  }

  companion object {
    const val TAG_JSON: Byte = 0x00
    const val TAG_MEDIA: Byte = 0x01
    const val MAX_FRAME = 64 * 1024 * 1024
    val REQUEST_TIMEOUT = 30.seconds
    private val INITIAL_BACKOFF = 200.milliseconds
    private val MAX_BACKOFF = 5.seconds
    /** A simulator boot waits for the device to come up. */
    private val localLongRequests = mapOf("boot_simulator" to 16.minutes)

    /** How long [method] gets to answer, at least [requested]. */
    fun timeoutFor(method: String, requested: Duration = REQUEST_TIMEOUT): Duration =
      maxOf(Transport.timeoutFor(method, requested), localLongRequests[method] ?: Duration.ZERO)
  }
}

/** `u32 BE length` + tag + body. */
fun encodeLocalFrame(tag: Byte, body: ByteArray): ByteArray {
  val length = 1 + body.size
  return ByteBuffer.allocate(4 + length).putInt(length).put(tag).put(body).array()
}

/** Reassembles length-prefixed frames from stream chunks; throws on a frame past [LocalTransport.MAX_FRAME]. */
class LocalFrameReader {
  private val buffer = ByteArrayOutputStream()

  fun feed(chunk: ByteArray): List<ByteArray> {
    buffer.write(chunk)
    val all = buffer.toByteArray()
    val frames = ArrayList<ByteArray>()
    var offset = 0
    while (all.size - offset >= 4) {
      val length = ByteBuffer.wrap(all, offset, 4).int
      if (length < 0 || length > LocalTransport.MAX_FRAME) throw IllegalStateException("frame too large: $length")
      if (all.size - offset - 4 < length) break
      frames += all.copyOfRange(offset + 4, offset + 4 + length)
      offset += 4 + length
    }
    if (offset > 0) {
      buffer.reset()
      buffer.write(all, offset, all.size - offset)
    }
    return frames
  }
}
