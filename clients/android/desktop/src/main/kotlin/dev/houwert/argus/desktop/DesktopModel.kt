package dev.houwert.argus.desktop

import dev.houwert.argus.app.navigation.Route
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.app.screens.session.sessionNav
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.core.backend.LocalBackend
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.HuddleStore
import dev.houwert.argus.core.stores.liveBackend
import dev.houwert.argus.core.stores.loadAgents
import dev.houwert.argus.core.stores.loadSessions
import dev.houwert.argus.core.stores.openAssistant
import dev.houwert.argus.core.stores.sendMessage
import dev.houwert.argus.desktopkit.platform.DesktopShell
import dev.houwert.argus.kit.protocol.generated.AssistantClient
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.kit.protocol.generated.Commands
import dev.houwert.argus.kit.protocol.generated.CommandsTypes
import dev.houwert.argus.core.stores.refreshProjects
import dev.houwert.argus.desktopkit.host.HostSupervisor
import dev.houwert.argus.desktopkit.platform.PlatformBridge
import dev.houwert.argus.desktop.shell.DesktopDestination
import dev.houwert.argus.desktop.shell.DesktopRouter
import dev.houwert.argus.desktop.shell.DesktopRoutes
import dev.houwert.argus.desktop.shell.DesktopSlots
import dev.houwert.argus.desktop.shell.NavigationHistory
import dev.houwert.argus.desktop.shell.PanelModel
import dev.houwert.argus.desktop.shell.PanelTabRef
import dev.houwert.argus.desktop.shell.ShellContext
import dev.houwert.argus.desktop.shell.UsagePin
import dev.houwert.argus.desktop.storage.DesktopAppStore
import dev.houwert.argus.desktop.settings.DesktopSettingsPage
import dev.houwert.argus.desktop.telemetry.DesktopTelemetry
import dev.houwert.argus.desktop.telemetry.DesktopTelemetryEvent
import dev.houwert.argus.desktopkit.update.Updater
import dev.houwert.argus.kit.net.Transport
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * The window's model: the supervised host, the stores over it, the route on screen and its
 * history, and the shell's panels. Runs on [scope], the UI thread.
 */
class DesktopModel(
  private val scope: CoroutineScope,
  val supervisor: HostSupervisor,
  val bridge: PlatformBridge,
  val updater: Updater,
  dataDir: File = DesktopConfig.dataDir,
  /** The app around the shared screens; built over [dataDir] unless a test hands one in. */
  val app: AppStore = DesktopAppStore.create(scope, dataDir),
) : ShellContext {
  override val host: HostStore get() = app.host

  init {
    host.assistantClient = if (DesktopShell.os == DesktopShell.Os.Windows) AssistantClient.windows else AssistantClient.linux
    // Beside the app's other caches; the folder is only touched once an image is fetched.
    host.chatImages.useDisk(File(DesktopConfig.cacheDir(), "chat-images"))
    host.chatImages.onFetchFailed = { DesktopTelemetry.capture(DesktopTelemetryEvent.ImageFetchFailed(it.reason.wire, it.retry, it.sizeBucket, it.source.wire)) }
  }
  val slots = DesktopSlots.standard()
  val panels = PanelModel(app.preferences)
  val usagePin = UsagePin(app.preferences)
  val history = NavigationHistory(ArgusRoute.Home)
  val huddles = HuddleStore(app.host)
  val appSettings = dev.houwert.argus.desktop.settings.AppSettingsModel(app.host)
  val deviceHosts = dev.houwert.argus.desktop.devicehosts.DeviceHostsModel(app.host)
  private var backend: LocalBackend? = null
  private var socket: String? = null

  /** The single source of truth for what the window shows. */
  override val route: StateFlow<ArgusRoute> get() = history.current

  /** The command palette, over the window. */
  val paletteShown = MutableStateFlow(false)
  /** The new session dialog: null when closed, else the project it starts on (empty for the last active one). */
  val newSession = MutableStateFlow<String?>(null)
  /** The Settings window, on a page; null while closed. */
  val settings = MutableStateFlow<ArgusRoute.Settings?>(null)
  /** The project whose settings sheet is open. */
  val projectSettings = MutableStateFlow<String?>(null)

  val router = DesktopRouter(
    object : DesktopRouter.Window {
      override fun destination(route: Route) = DesktopRoutes.destination(route) { host.statusByAgent.value[it]?.sessionId }
      override fun navigate(to: ArgusRoute) = this@DesktopModel.navigate(to)
      override fun openRuntimeTab(tab: String, arg: String?) = this@DesktopModel.openRuntimeTab(tab, arg)
      override fun newSession(repoRoot: String?) = showNewSession(repoRoot)
      override fun back() { goBack() }
    },
  )

  /** One navigation per user action. Settings and a project's settings open over the window instead. */
  override fun navigate(to: ArgusRoute) {
    newSession.value = null
    paletteShown.value = false
    when (to) {
      is ArgusRoute.Settings -> settings.value = to
      // Widgets are managed in Settings, as on the Mac.
      is ArgusRoute.Widgets -> settings.value = ArgusRoute.Settings(DesktopSettingsPage.Widgets.id)
      is ArgusRoute.ProjectSettings -> projectSettings.value = to.repoRoot
      is ArgusRoute.Session -> {
        to.agentId?.let { router.sessionNav.focusSession(to.id, it) }
        history.push(ArgusRoute.Session(to.id))
      }
      else -> history.push(to)
    }
  }

  /** `/assistant` in the window and, with [text], asks it that; one open shared with the chat's own. */
  fun askAssistant(text: String?, surface: AssistantSurface) {
    navigate(ArgusRoute.Assistant)
    scope.launch {
      val opened = host.assistant.value ?: host.openAssistant(surface) ?: return@launch
      val question = text?.trim().orEmpty()
      if (question.isNotEmpty()) host.sendMessage(opened.agentId, question)
    }
  }

  fun goBack(): Boolean = history.goBack().also { if (it) DesktopTelemetry.capture(DesktopTelemetryEvent.HistoryMoved("back")) }

  fun goForward(): Boolean = history.goForward().also { if (it) DesktopTelemetry.capture(DesktopTelemetryEvent.HistoryMoved("forward")) }

  fun showNewSession(repoRoot: String?) {
    newSession.value = repoRoot.orEmpty()
  }

  /** The panel key for the route on screen: its session, or the screens off one. */
  val panelSession: String? get() = route.value.sessionId

  fun togglePanel() {
    val session = panelSession
    val state = panels.state(session)
    // An empty panel opens on its first tab rather than on nothing.
    if (!state.open && state.tabs.isEmpty()) {
      slots.runtimeTabs(route.value).firstOrNull()?.let { return openTab(PanelTabRef(it.id)) }
    }
    panels.toggle(session)
    DesktopTelemetry.capture(DesktopTelemetryEvent.PanelToggled(panels.state(session).open, session != null))
  }

  override fun openRuntimeTab(tab: String, arg: String?) {
    if (slots.runtimeTab(tab) == null) return
    openTab(PanelTabRef(tab, arg))
  }

  /** Opens [ref] in the panel of the session on screen, in front. */
  fun openTab(ref: PanelTabRef) {
    panels.open(panelSession, ref)
    DesktopTelemetry.capture(DesktopTelemetryEvent.RuntimeTabOpened(ref.tab))
  }

  override fun openExternal(url: String) = dev.houwert.argus.desktopkit.platform.DesktopShell.openUrl(url)

  override fun openPath(path: String) = dev.houwert.argus.desktopkit.platform.DesktopShell.openPath(path)

  override fun reveal(path: String) = dev.houwert.argus.desktopkit.platform.DesktopShell.reveal(path)

  /** Registers the git repository at [path] as a project; null on success, else why not. */
  suspend fun addProject(path: String): String? {
    val backend = host.liveBackend ?: return "Argus isn't connected yet."
    return try {
      backend.request(Commands.AddRepoRoot, CommandsTypes.AddRepoRootParams(path))
      runCatching { backend.request(Commands.OnboardingRegisterProject, CommandsTypes.OnboardingRegisterProjectParams(path)) }
      host.refreshProjects()
      openProject(path)
      null
    } catch (e: Exception) {
      e.message ?: "Couldn't add this folder."
    }
  }

  /** Add Project: the folder dialog, then the project's root session on screen; null on success or cancel, else why not. */
  suspend fun chooseAndAddProject(): String? {
    val path = dev.houwert.argus.desktopkit.platform.FolderPicker.choose("Add Project") ?: return null
    addProject(path)?.let {
      DesktopTelemetry.capture(DesktopTelemetryEvent.ProjectAdded(success = false))
      return it
    }
    DesktopTelemetry.capture(DesktopTelemetryEvent.ProjectAdded(success = true))
    val root = host.sessionsByRepo.value[path]?.firstOrNull()
    navigate(root?.let { ArgusRoute.Session(it.id) } ?: ArgusRoute.Home)
    return null
  }

  /** Makes sure the project's root session exists (the host makes it idempotently), then loads its lists. */
  suspend fun openProject(repoRoot: String) {
    runCatching { host.liveBackend?.request(Commands.CreateProjectRootSession, CommandsTypes.CreateProjectRootSessionParams(repoRoot)) }
    host.loadSessions(repoRoot)
    host.loadAgents(repoRoot)
  }

  fun start() {
    // The assistant was asked from here to show a screen; `/settings/…` opens that Settings page.
    scope.launch { host.assistantNavigation.collect { path -> ArgusRoute.parse(path)?.let(::navigate) } }
    scope.launch { supervisor.state.collectLatest { follow() } }
    // A project added while connected (here or from another device) needs its sessions too.
    scope.launch {
      host.projects.collect { projects ->
        for (project in projects) if (project.repoRoot !in host.sessionsByRepo.value) host.loadSessions(project.repoRoot)
      }
    }
    scope.launch { history.current.collect { DesktopTelemetry.capture(DesktopTelemetryEvent.ScreenViewed(it.pattern)) } }
    scope.launch {
      updater.state.collect { state ->
        val stage = when (state) {
          is dev.houwert.argus.desktopkit.update.Updater.State.Available -> "offered"
          is dev.houwert.argus.desktopkit.update.Updater.State.Downloading -> "installing"
          is dev.houwert.argus.desktopkit.update.Updater.State.Failed -> "failed"
          else -> null
        }
        stage?.let { DesktopTelemetry.capture(DesktopTelemetryEvent.Update(it, DesktopConfig.channel)) }
      }
    }
    supervisor.onEvent = { event ->
      val (name, restarts) = when (event) {
        is HostSupervisor.Event.Started -> "started" to event.restarts
        is HostSupervisor.Event.Crashed -> "crashed" to event.attempt
        is HostSupervisor.Event.GaveUp -> "gave_up" to event.crashes
        is HostSupervisor.Event.LockConflict -> "lock_conflict" to 0
        is HostSupervisor.Event.AttachedTo -> "attached" to 0
        is HostSupervisor.Event.HolderExited -> "holder_exited" to 0
        else -> null to 0
      }
      name?.let { DesktopTelemetry.capture(DesktopTelemetryEvent.HostEvent(it, restarts)) }
    }
    supervisor.start()
    updater.start()
  }

  /** Connect when the supervisor has a host for us, drop the connection when it hasn't. */
  private suspend fun follow() {
    val path = supervisor.socketPath
    if (path == socket) return
    backend?.let {
      DesktopTelemetry.detach()
      bridge.detach()
      host.detach()
    }
    backend = null
    socket = path
    bridge.keepAwake(supervisor.state.value == HostSupervisor.State.Running)
    bridge.role = if (supervisor.state.value is HostSupervisor.State.Attached) PlatformBridge.Role.Viewer else PlatformBridge.Role.Platform
    if (path == null) return
    val live = LocalBackend(path) { envelope -> scope.launch { bridge.handle(envelope) } }
    backend = live
    // The UI socket is the console: every tier.
    host.setCapabilities(LOCAL_CAPABILITIES)
    host.beginConnecting()
    host.attach(live)
    scope.launch {
      live.transport.state.first { it == Transport.State.Ready }
      // The host's word for this connection's tiers, over the console default above.
      runCatching { live.request(Methods.DeviceCapabilities, MethodsTypes.DeviceCapabilitiesParams()) }
        .onSuccess { host.setCapabilities(it.capabilities) }
      bridge.attach(live)
      DesktopTelemetry.attach(live, scope)
      host.refreshProjects()
      for (project in host.projects.value) openProject(project.repoRoot)
      huddles.load()
      appSettings.load()
      // A first launch has nothing to show yet: set up instead.
      if (host.projects.value.isEmpty() && route.value == ArgusRoute.Home) history.replace(ArgusRoute.Onboarding)
      if (DesktopConfig.isDev) DevDriver.connected(this@DesktopModel)
    }
  }

  suspend fun shutdown() {
    backend?.disconnect()
    supervisor.stop()
  }

  companion object {
    val LOCAL_CAPABILITIES = listOf("monitor", "control", "admin")
  }
}
