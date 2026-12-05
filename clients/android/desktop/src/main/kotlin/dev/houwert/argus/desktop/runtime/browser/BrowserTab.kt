package dev.houwert.argus.desktop.runtime.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.key.utf16CodePoint
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.pointer.PointerButton
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.devices.DPoint
import dev.houwert.argus.core.devices.DSize
import dev.houwert.argus.core.devices.DeviceGeometry
import dev.houwert.argus.core.devices.RuntimeStreamHub
import dev.houwert.argus.core.devices.claimDevice
import dev.houwert.argus.core.devices.loadClaimStatus
import dev.houwert.argus.core.devices.DeviceSession
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.observeIpc
import dev.houwert.argus.desktop.runtime.RuntimeServices
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktop.shell.RuntimeTabScope
import dev.houwert.argus.kit.media.MediaMessage
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.ui.components.Banner
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.FlatIconButton
import dev.houwert.argus.ui.components.MutedText
import dev.houwert.argus.ui.devices.DeviceVideoHandle
import dev.houwert.argus.ui.devices.DeviceVideoView
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.platform.pointingHand
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

private const val FALLBACK_URL = "https://argus.houwert.dev"

/**
 * The session's Conductor-driven Chromium: its JPEG screencast, an address bar, back, forward,
 * reload, viewport presets and DevTools, with the pointer, wheel and keys forwarded in viewport pixels.
 */
@Composable
fun BrowserTab(scope: RuntimeTabScope) {
  val host = scope.context.host
  val services = remember(host) { RuntimeServices.of(host) }
  val state = services.browser
  val sessionId = scope.sessionId ?: "global"
  val connection by host.connection.collectAsState()
  val configs by services.terminals.configByRepo.collectAsState()
  val claims by host.deviceClaims.collectAsState()
  val connectionId by host.connectionId.collectAsState()
  val coroutines = rememberCoroutineScope()
  val handle = remember(sessionId) { DeviceVideoHandle() }
  var url by remember(sessionId) { mutableStateOf(state.urls[sessionId].orEmpty()) }
  var canGoBack by remember(sessionId) { mutableStateOf(false) }
  var canGoForward by remember(sessionId) { mutableStateOf(false) }
  var receiving by remember(sessionId) { mutableStateOf(false) }
  var presetId by remember { mutableStateOf(state.preset) }
  val repoRoot = scope.sessionId?.let(services::session)?.repoRoot
  val config = repoRoot?.let { configs[it] }
  val custom = BrowserPreset.custom(config?.browserPresets.orEmpty())
  val preset = BrowserPreset.resolve(presetId, custom)
  val claimId = "browser:$sessionId"
  val otherHolder = DeviceSession.otherHolder(claims[claimId], connectionId)

  fun <P> send(command: RemoteCommand<P, *>, params: P) {
    val backend = host.backend ?: return
    coroutines.launch { runCatching { backend.request(command, params) } }
  }

  DisposableEffect(sessionId) {
    val stopNav = host.observeIpc { channel, args, _ ->
      val nav = args.firstOrNull() as? JsonObject ?: return@observeIpc
      if (channel != "browser_view:nav" || nav["sessionId"]?.jsonPrimitive?.contentOrNull != sessionId) return@observeIpc
      nav["url"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotEmpty() }?.let {
        url = it
        state.urls[sessionId] = it
      }
      canGoBack = (nav["canGoBack"] as? JsonPrimitive)?.content == "true"
      canGoForward = (nav["canGoForward"] as? JsonPrimitive)?.content == "true"
    }
    onDispose {
      stopNav()
      handle.release()
    }
  }
  // Reserve the browser, load its start URL once, and stream it; again on a reconnect.
  LaunchedEffect(sessionId, connection == Transport.State.Ready) {
    if (connection != Transport.State.Ready) return@LaunchedEffect
    val backend = host.backend ?: return@LaunchedEffect
    // The project's start URL and presets come first, so the browser is reserved once.
    repoRoot?.let { services.terminals.loadConfig(it) }
    val config = repoRoot?.let { services.terminals.configByRepo.value[it] }
    val preset = BrowserPreset.resolve(presetId, BrowserPreset.custom(config?.browserPresets.orEmpty()))
    val start = state.urls[sessionId] ?: BrowserPreset.normalize(config?.browserUrl ?: FALLBACK_URL)
    url = start
    state.urls[sessionId] = start
    runCatching { backend.request(Commands.BrowserViewEnsure, CommandsTypes.BrowserViewEnsureParams(sessionId)) }
    runCatching { backend.request(Commands.BrowserUpdatePreset, CommandsTypes.BrowserUpdatePresetParams(sessionId, preset.wire)) }
    if (state.opened.add(sessionId)) {
      runCatching { backend.request(Commands.BrowserViewNavigate, CommandsTypes.BrowserViewNavigateParams(sessionId, start)) }
    }
    host.loadClaimStatus(claimId)
    val detach = services.streams.attach(RuntimeStreamHub.Subject.Browser(sessionId)) { message ->
      if (message is MediaMessage.Jpeg) handle.receive(message)
    }
    try {
      kotlinx.coroutines.awaitCancellation()
    } finally {
      detach?.invoke()
    }
  }

  val theme = ArgusTheme.colors
  Column(Modifier.fillMaxSize()) {
    Row(
      Modifier.fillMaxWidth().height(40.dp).padding(horizontal = 6.dp),
      horizontalArrangement = Arrangement.spacedBy(2.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      FlatIconButton(Icon.chevronLeft, "Back", enabled = canGoBack, size = 28.dp) {
        send(Commands.BrowserViewBack, CommandsTypes.BrowserViewBackParams(sessionId))
      }
      FlatIconButton(Icon.chevronRight, "Forward", enabled = canGoForward, size = 28.dp) {
        send(Commands.BrowserViewForward, CommandsTypes.BrowserViewForwardParams(sessionId))
      }
      FlatIconButton(Icon.refresh, "Reload", enabled = url.isNotEmpty(), size = 28.dp) {
        send(Commands.BrowserViewReload, CommandsTypes.BrowserViewReloadParams(sessionId))
      }
      AddressField(url, { url = it }, Modifier.weight(1f)) {
        val next = BrowserPreset.normalize(url)
        if (next.isEmpty()) return@AddressField
        url = next
        state.urls[sessionId] = next
        state.opened += sessionId
        send(Commands.BrowserViewNavigate, CommandsTypes.BrowserViewNavigateParams(sessionId, next))
      }
      PresetMenu(preset, custom) { picked ->
        presetId = picked.id
        state.preset = picked.id
        send(Commands.BrowserUpdatePreset, CommandsTypes.BrowserUpdatePresetParams(sessionId, picked.wire))
      }
      FlatIconButton(Icon.tools, "DevTools", size = 28.dp) {
        coroutines.launch {
          val devtools = runCatching { host.backend?.request(Commands.BrowserDevtools, CommandsTypes.BrowserDevtoolsParams(sessionId)) }.getOrNull()
          if (devtools != null) {
            DevToolsWindows.show(sessionId, devtools.devtoolsFrontendUrl, url)
            DesktopTelemetry.capture(DesktopTelemetryEvent.DevToolsOpened)
          }
        }
      }
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(theme.border))
    otherHolder?.let { holder ->
      Banner(
        "${holder.label} is controlling this browser.", Modifier.padding(8.dp), tone = Tone.Warning,
        actionLabel = "Take control", onAction = { coroutines.launch { host.claimDevice(claimId, force = true) } },
      )
    }
    BrowserStage(host, sessionId, handle, preset, enabled = otherHolder == null, onFirstFrame = { receiving = true }, modifier = Modifier.weight(1f))
    if (!receiving) MutedText("Waiting for frames", Modifier.padding(8.dp))
  }
}

@Composable
private fun AddressField(value: String, onChange: (String) -> Unit, modifier: Modifier, onSubmit: () -> Unit) {
  val theme = ArgusTheme.colors
  BasicTextField(
    value, onChange,
    modifier.height(28.dp).background(theme.bgSecondary, RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 5.dp),
    singleLine = true,
    textStyle = argusFont(13).copy(color = theme.text),
    cursorBrush = SolidColor(theme.accent),
    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
    keyboardActions = KeyboardActions(onGo = { onSubmit() }),
    decorationBox = { inner ->
      Box(contentAlignment = Alignment.CenterStart) {
        if (value.isEmpty()) Text("Enter URL", color = theme.textMuted, style = argusFont(13))
        inner()
      }
    },
  )
}

@Composable
private fun PresetMenu(preset: BrowserPreset, custom: List<BrowserPreset>, onPick: (BrowserPreset) -> Unit) {
  var open by remember { mutableStateOf(false) }
  Box {
    Btn(preset.label, tone = ButtonTone.Ghost, small = true, hugs = true, icon = Icon.chevronDown) { open = true }
    DropdownMenu(open, { open = false }) {
      for (option in BrowserPreset.builtIn + custom) {
        DropdownMenuItem(
          { Text("${option.label} (${option.width.toInt()}×${option.height.toInt()})") },
          { open = false; onPick(option) },
          Modifier.pointingHand(),
        )
      }
    }
  }
}

/** The screencast with the pointer, wheel and keys sent on in the page's own pixels. */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun BrowserStage(
  host: HostStore,
  sessionId: String,
  handle: DeviceVideoHandle,
  preset: BrowserPreset,
  enabled: Boolean,
  onFirstFrame: () -> Unit,
  modifier: Modifier,
) {
  val theme = ArgusTheme.colors
  val scope = rememberCoroutineScope()
  var stage by remember { mutableStateOf(IntSize.Zero) }
  val focus = remember { FocusRequester() }
  fun viewport(x: Float, y: Float): DPoint? {
    val frame = handle.frameSize
    val natural = if (frame == IntSize.Zero) DSize(preset.width, preset.height) else DSize(frame.width.toDouble(), frame.height.toDouble())
    val point = DeviceGeometry(natural, DSize(stage.width.toDouble(), stage.height.toDouble())).normalize(DPoint(x.toDouble(), y.toDouble())) ?: return null
    return DPoint(point.x * natural.width, point.y * natural.height)
  }
  fun <P> send(command: RemoteCommand<P, *>, params: P) {
    val backend = host.backend ?: return
    scope.launch { runCatching { backend.request(command, params) } }
  }
  fun mouse(type: CommandsTypes.BrowserMouseEventParamsType, x: Float, y: Float, button: PointerButton?) {
    val at = viewport(x, y) ?: return
    val wire = when (button) {
      null -> null
      PointerButton.Secondary -> CommandsTypes.BrowserMouseEventParamsButton.right
      PointerButton.Tertiary -> CommandsTypes.BrowserMouseEventParamsButton.middle
      else -> CommandsTypes.BrowserMouseEventParamsButton.left
    }
    send(Commands.BrowserMouseEvent, CommandsTypes.BrowserMouseEventParams(sessionId, type, at.x, at.y, wire))
  }
  Box(
    modifier.fillMaxWidth().background(theme.mediaBg).onSizeChanged { stage = it }
      .focusRequester(focus).focusable()
      .onPointerEvent(PointerEventType.Press) { event ->
        if (!enabled) return@onPointerEvent
        focus.requestFocus()
        val change = event.changes.first()
        mouse(CommandsTypes.BrowserMouseEventParamsType.down, change.position.x, change.position.y, event.button ?: PointerButton.Primary)
      }
      .onPointerEvent(PointerEventType.Release) { event ->
        if (!enabled) return@onPointerEvent
        val change = event.changes.first()
        mouse(CommandsTypes.BrowserMouseEventParamsType.up, change.position.x, change.position.y, event.button ?: PointerButton.Primary)
      }
      .onPointerEvent(PointerEventType.Move) { event ->
        if (!enabled) return@onPointerEvent
        val change = event.changes.first()
        mouse(CommandsTypes.BrowserMouseEventParamsType.move, change.position.x, change.position.y, null)
      }
      .onPointerEvent(PointerEventType.Scroll) { event ->
        if (!enabled) return@onPointerEvent
        val change = event.changes.first()
        val at = viewport(change.position.x, change.position.y) ?: return@onPointerEvent
        // A wheel notch is about three lines, as a browser scrolls it.
        send(
          Commands.BrowserWheelEvent,
          CommandsTypes.BrowserWheelEventParams(sessionId, at.x, at.y, change.scrollDelta.x * 48.0, change.scrollDelta.y * 48.0),
        )
      }
      .onKeyEvent { event ->
        if (!enabled) return@onKeyEvent false
        val key = domKey(event.key, event.utf16CodePoint) ?: return@onKeyEvent false
        val type = when (event.type) {
          KeyEventType.KeyDown -> CommandsTypes.BrowserKeyboardEventParamsType.down
          KeyEventType.KeyUp -> CommandsTypes.BrowserKeyboardEventParamsType.up
          else -> return@onKeyEvent false
        }
        send(Commands.BrowserKeyboardEvent, CommandsTypes.BrowserKeyboardEventParams(sessionId, type, key))
        true
      },
  ) {
    DeviceVideoView(handle, Modifier.fillMaxSize(), onFirstFrame)
  }
}
