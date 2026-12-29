package dev.houwert.argus.app.gallery

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import dev.houwert.argus.app.LocalAppStore
import dev.houwert.argus.app.LocalRouter
import dev.houwert.argus.app.navigation.Router
import dev.houwert.argus.app.screens.assistant.AssistantChat
import dev.houwert.argus.kit.protocol.generated.AssistantSurface
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.OpenedAssistant
import dev.houwert.argus.app.screens.git.PullRequestChecksMemory
import dev.houwert.argus.app.screens.git.PullRequestDetailView
import dev.houwert.argus.app.screens.git.PullRequestTab
import dev.houwert.argus.ui.transcript.LocalCiCardClock
import dev.houwert.argus.app.screens.git.rememberPullRequestDetailModel
import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.core.backend.HostBackend
import dev.houwert.argus.core.backend.HostBackendKind
import dev.houwert.argus.core.backend.HostEvent
import dev.houwert.argus.kit.account.AccountAuthenticating
import dev.houwert.argus.kit.account.AccountServiceConfig
import dev.houwert.argus.kit.net.NetworkPathWatcher
import dev.houwert.argus.kit.protocol.RemoteCommand
import dev.houwert.argus.kit.storage.InMemoryKeyValueStore
import dev.houwert.argus.kit.storage.InMemorySealedFiles
import dev.houwert.argus.kit.storage.InMemorySecretStore
import dev.houwert.argus.kit.storage.Keystore
import dev.houwert.argus.kit.storage.Preferences
import dev.houwert.argus.app.screens.widgets.WidgetIntroSheet
import dev.houwert.argus.app.screens.widgets.WidgetsScreen
import dev.houwert.argus.ui.gallery.GalleryScreenStory
import dev.houwert.argus.ui.gallery.WidgetFixtures
import dev.houwert.argus.ui.widgets.ProvideWidgetNow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/** The screens the `:ui` gallery can't reach on its own, each against fixtures. */
fun galleryScreens(): List<GalleryScreenStory> = listOf(
  pullRequestStory("git/pull-request", "Pull request", PullRequestScenario.DraftConflicts),
  pullRequestStory("git/pull-request/approved", "Approved", PullRequestScenario.Approved),
  pullRequestStory("git/pull-request/merged", "Merged", PullRequestScenario.Merged),
  // Failing checks and a required review, for a viewer GitHub lets bypass: Bypass rules and merge.
  pullRequestStory("git/pull-request/bypass", "Bypass rules", PullRequestScenario.Bypass),
  // No body: the muted line with Edit beside it, no card.
  pullRequestStory("git/pull-request/no-description", "No description", PullRequestScenario.NoDescription),
  pullRequestStory("git/pull-request/editing", "Editing", PullRequestScenario.DraftConflicts, editing = true),
  // The merge box's Checks cell unfolded: failing and in progress open, skipped and passed folded, Required tags.
  checksStory("git/pull-request/checks", "Checks, unfolded", PullRequestTab.Overview),
  checksStory("git/pull-request/checks-tab", "Checks tab", PullRequestTab.Checks),
  assistantStory("assistant/empty", "Assistant, empty", AssistantScenario.Empty),
  assistantStory("assistant/failed", "Assistant, failed to open", AssistantScenario.Failed),
  assistantStory("assistant/needs-control", "Assistant, watch only", AssistantScenario.WatchOnly),
  widgetsStory("widgets", "Widgets", WidgetsScenario.Widgets),
  widgetsStory("widgets/empty", "Widgets, none yet", WidgetsScenario.Empty),
  widgetsStory("widgets/needs-control", "Widgets, watch only", WidgetsScenario.WatchOnly),
  widgetsStory("widgets/intro", "Widgets intro", WidgetsScenario.Intro),
)

private enum class WidgetsScenario { Widgets, Empty, WatchOnly, Intro }

/** The Widgets screen against a computer's widgets in every state, on the Mac's ids; the intro over it. */
private fun widgetsStory(id: String, title: String, scenario: WidgetsScenario) =
  GalleryScreenStory(id, title) {
    val app = rememberGalleryApp(id) {
      mapOf(
        Methods.WidgetsList.name to MethodsTypes.WidgetsListResult(if (scenario == WidgetsScenario.Empty) emptyList() else WidgetFixtures.widgets),
        Methods.WidgetsTemplates.name to MethodsTypes.WidgetsTemplatesResult(WidgetFixtures.templates),
      )
    }
    if (scenario == WidgetsScenario.WatchOnly) app.host.setCapabilities(listOf("monitor"))
    LaunchedEffect(app) { app.widgets.refresh() }
    val router = remember { Router() }
    CompositionLocalProvider(LocalAppStore provides app, LocalRouter provides router) {
      ProvideWidgetNow(WidgetFixtures.NOW) {
        WidgetsScreen(widgetId = "w-release".takeIf { scenario == WidgetsScenario.Widgets })
        if (scenario == WidgetsScenario.Intro) WidgetIntroSheet(WidgetFixtures.templates, onBrowse = {}, onClose = {})
      }
    }
  }

private enum class AssistantScenario { Empty, Failed, WatchOnly }

/** The assistant's chat as the sheet and Windows/Linux show it, on the Mac's ids. */
private fun assistantStory(id: String, title: String, scenario: AssistantScenario) =
  GalleryScreenStory(id, title) {
    val app = rememberGalleryApp(id) {
      when (scenario) {
        AssistantScenario.Empty -> mapOf(
          Methods.AssistantOpen.name to OpenedAssistant("assistant-gallery", "assistant"),
          Methods.AssistantChanges.name to MethodsTypes.AssistantChangesResult(emptyList()),
          Methods.AgentsTranscript.name to MethodsTypes.AgentsTranscriptResult(emptyList()),
        )
        AssistantScenario.WatchOnly -> emptyMap()
        AssistantScenario.Failed -> mapOf(
          Methods.AssistantOpen.name to IllegalStateException("Claude Code isn't signed in on this computer, so the assistant can't start."),
        )
      }
    }
    if (scenario == AssistantScenario.WatchOnly) app.host.setCapabilities(listOf("monitor"))
    CompositionLocalProvider(LocalAppStore provides app) {
      AssistantChat(AssistantSurface.panel, Modifier.fillMaxSize()) {}
    }
  }

private fun pullRequestStory(id: String, title: String, scenario: PullRequestScenario, editing: Boolean = false) =
  GalleryScreenStory(id, title) {
    val app = rememberGalleryApp(id) { PullRequestGalleryFixtures.replies(scenario) }
    val repo = PullRequestGalleryFixtures.REPO
    val number = scenario.number
    val model = rememberPullRequestDetailModel(app.pullRequests, app.host, repo, number)
    // The checks stories unfold #482's cell; these show it folded.
    remember(id) { PullRequestChecksMemory.of(repo, number).unfolded = false }
    if (editing) {
      val detail = app.pullRequests.detailById.collectAsState().value["$repo#$number"]
      LaunchedEffect(detail != null) { if (detail != null && model.bodyDraft == null) model.editBody(detail) }
    }
    CompositionLocalProvider(LocalAppStore provides app) {
      PullRequestDetailView(app.pullRequests, app.host, repo, number, model = model)
    }
  }

private fun checksStory(id: String, title: String, tab: PullRequestTab) =
  GalleryScreenStory(id, title) {
    val app = rememberGalleryApp(id) { PullRequestGalleryFixtures.checksReplies() }
    val repo = PullRequestGalleryFixtures.REPO
    val number = PullRequestScenario.DraftConflicts.number
    val model = rememberPullRequestDetailModel(app.pullRequests, app.host, repo, number, tab)
    remember(id) { PullRequestChecksMemory.of(repo, number).unfolded = tab == PullRequestTab.Overview }
    // A check's tap pushes its run; the gallery has nowhere to go, so a router of its own.
    val router = remember { Router() }
    CompositionLocalProvider(LocalAppStore provides app, LocalRouter provides router, LocalCiCardClock provides PullRequestGalleryFixtures.CHECKS_NOW) {
      PullRequestDetailView(app.pullRequests, app.host, repo, number, model = model)
    }
  }

/** An [AppStore] attached to fixtures, with control, so the screens show what a paired phone sees. */
@Composable
private fun rememberGalleryApp(key: String, replies: () -> Map<String, Any>): AppStore {
  val scope = rememberCoroutineScope()
  return remember(key) {
    AppStore(
      scope = scope,
      keystore = Keystore(InMemorySecretStore()),
      preferences = Preferences(InMemoryKeyValueStore()),
      sealedFiles = InMemorySealedFiles(),
      networkPaths = NoNetworkPaths,
      defaultDeviceName = "Gallery",
      accountAuth = NoAccount,
    ).also {
      it.host.attach(FixtureBackend(replies()))
      it.host.setCapabilities(listOf("monitor", "control"))
    }
  }
}

/** Answers by method name from [replies], a [Throwable] failing that call; anything else fails as a missing fixture. */
private class FixtureBackend(private val replies: Map<String, Any>) : HostBackend {
  override val kind = HostBackendKind.Gateway

  override fun events(): Flow<HostEvent> = emptyFlow()

  @Suppress("UNCHECKED_CAST")
  override suspend fun <P, R> request(command: RemoteCommand<P, R>, params: P): R =
    when (val reply = replies[command.name] ?: error("The gallery has no fixture for ${command.name}.")) {
      is Throwable -> throw reply
      else -> reply as R
    }

  override suspend fun subscribe(agentId: String, on: Boolean) {}

  override suspend fun disconnect() {}
}

private object NoNetworkPaths : NetworkPathWatcher {
  override fun start(onChange: () -> Unit) = Unit
  override fun stop() = Unit
}

private object NoAccount : AccountAuthenticating {
  override suspend fun configure(config: AccountServiceConfig) = Unit
  override val isSignedIn: Boolean get() = false
  override suspend fun signInWithApple(idToken: String?) = unsupported()
  override suspend fun signInWithGitHub() = unsupported()
  override suspend fun sendEmailCode(email: String) = unsupported()
  override suspend fun verifyEmailCode(code: String) = unsupported()
  override suspend fun token(): String? = null
  override suspend fun signOut() = Unit

  private fun unsupported(): Nothing = throw UnsupportedOperationException("The gallery doesn't sign in")
}
