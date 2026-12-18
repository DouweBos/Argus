package dev.houwert.argus.ui.composer

import dev.houwert.argus.core.starprompt.respondStarPrompt
import dev.houwert.argus.core.stores.ContinueSource
import dev.houwert.argus.core.stores.DraftWriter
import dev.houwert.argus.core.stores.addComposerDraftImages
import dev.houwert.argus.core.stores.clearComposerDraft
import dev.houwert.argus.core.stores.getComposerDraft
import dev.houwert.argus.core.stores.removeComposerDraftImage
import dev.houwert.argus.core.stores.setComposerDraftElements
import dev.houwert.argus.core.stores.setComposerDraftImageEdits
import dev.houwert.argus.core.stores.setComposerDraftText
import dev.houwert.argus.core.stores.CrossProjectFailure
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.core.stores.MessageQuote
import dev.houwert.argus.core.stores.switchRunner
import dev.houwert.argus.core.stores.crossProjectCandidates
import dev.houwert.argus.core.stores.makeCrossProject
import dev.houwert.argus.core.stores.SideQuestion
import dev.houwert.argus.core.stores.askSide
import dev.houwert.argus.core.stores.canContinueElsewhere
import dev.houwert.argus.core.stores.clearSideQuestions
import dev.houwert.argus.core.stores.continueOnRunner
import dev.houwert.argus.core.stores.continueRunners
import dev.houwert.argus.core.stores.dismissLimitResume
import dev.houwert.argus.core.stores.handoffAgent
import dev.houwert.argus.core.stores.interrupt
import dev.houwert.argus.core.stores.lastKnownModels
import dev.houwert.argus.core.stores.limitHandoffAccounts
import dev.houwert.argus.core.stores.listFiles
import dev.houwert.argus.core.stores.loadCapabilities
import dev.houwert.argus.core.stores.loadQueue
import dev.houwert.argus.core.stores.loadRunners
import dev.houwert.argus.core.stores.loadSessions
import dev.houwert.argus.core.stores.loadStartOptions
import dev.houwert.argus.core.stores.queueMessage
import dev.houwert.argus.core.stores.resolveMentionPath
import dev.houwert.argus.core.stores.ResumeVia
import dev.houwert.argus.core.stores.replaceStoppedAgent
import dev.houwert.argus.core.stores.respond
import dev.houwert.argus.core.stores.resumeAgent
import dev.houwert.argus.core.stores.sendMessage
import dev.houwert.argus.core.stores.sendSideToAgent
import dev.houwert.argus.core.stores.setEffort
import dev.houwert.argus.core.stores.setModel
import dev.houwert.argus.core.stores.setPermissionMode
import dev.houwert.argus.core.stores.supportsSideQuestion
import dev.houwert.argus.core.stores.visibleMessages
import dev.houwert.argus.core.transcript.PendingPrompts
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.ComposerDraft
import dev.houwert.argus.kit.protocol.generated.ComposerDraftChange
import dev.houwert.argus.kit.protocol.generated.ComposerDraftElement
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImage
import dev.houwert.argus.kit.protocol.generated.ComposerDraftImageEdits
import dev.houwert.argus.kit.protocol.generated.LimitHandoffAccount
import dev.houwert.argus.kit.protocol.generated.Methods
import dev.houwert.argus.kit.protocol.generated.MethodsTypes
import dev.houwert.argus.kit.protocol.generated.RemoteAgentCapabilities
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus
import dev.houwert.argus.kit.protocol.generated.RemoteClaudeAccount
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment
import dev.houwert.argus.kit.protocol.generated.RemoteMentionPathResult
import dev.houwert.argus.kit.protocol.generated.RemoteMessage
import dev.houwert.argus.kit.protocol.generated.RemoteModelInfo
import dev.houwert.argus.kit.protocol.generated.RemotePermissionMode
import dev.houwert.argus.kit.protocol.generated.RemoteProject
import dev.houwert.argus.kit.protocol.generated.RemoteRunner
import dev.houwert.argus.kit.protocol.generated.RemoteSession
import dev.houwert.argus.kit.protocol.generated.RemoteToolCall
import dev.houwert.argus.kit.protocol.generated.StarPromptAction
import dev.houwert.argus.kit.protocol.generated.StarPromptResponse
import java.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext

/**
 * The slice of `HostStore` a composer reads and acts on, so `ComposerModel` and the composer's
 * cards can be driven by a fake in tests and the gallery.
 */
interface ComposerHost {
  val statusByAgent: StateFlow<Map<String, RemoteAgentStatus>>
  val capabilitiesByAgent: StateFlow<Map<String, RemoteAgentCapabilities>>
  val startOptionsBySession: StateFlow<Map<String, RemoteAgentCapabilities>>
  val followUpsByAgent: StateFlow<Map<String, List<String>>>
  val effortByAgent: StateFlow<Map<String, String>>
  val claudeAccounts: StateFlow<List<RemoteClaudeAccount>?>
  val activeClaudeAccountId: StateFlow<String?>
  val projects: StateFlow<List<RemoteProject>>
  val runners: StateFlow<List<RemoteRunner>>
  val sessionsByRepo: StateFlow<Map<String, List<RemoteSession>>>
  val sideQuestionsByAgent: StateFlow<Map<String, List<SideQuestion>>>
  /** Everything the getters below read, so a view can recompose when any of it moves. */
  val observed: List<StateFlow<*>>
  val hasControl: Boolean

  fun claudeAccountId(sessionId: String): String?
  fun repoRoot(sessionId: String): String?
  fun visibleMessages(key: String): List<RemoteMessage>
  /** Top-level calls in `messages` the agent is waiting on. */
  fun pendingCalls(agentKey: String, messages: List<RemoteMessage>): List<RemoteToolCall>
  fun lastKnownModels(runnerId: String?): List<RemoteModelInfo>
  fun supportsSideQuestion(agentId: String): Boolean
  fun continueRunners(agentId: String): List<RemoteRunner>
  fun describe(error: Throwable): String

  suspend fun sendMessage(agentId: String, message: String, images: List<RemoteImageAttachment>, displayText: String?, quote: MessageQuote? = null)
  suspend fun queueMessage(agentId: String, message: String, images: List<RemoteImageAttachment>, displayText: String, quote: MessageQuote? = null)
  suspend fun interrupt(agentId: String)
  /** Answers a permission prompt; voice mode's spoken allow or deny. */
  suspend fun respond(agentId: String, toolUseId: String, decision: String)
  suspend fun dismissLimitResume(agentId: String)
  suspend fun setModel(agentId: String, model: String)
  /** True when the host waits for the running reply first; null when it failed, already reported. */
  suspend fun switchRunner(agentId: String, runnerId: String, model: String?): Boolean?
  suspend fun setPermissionMode(agentId: String, mode: RemotePermissionMode)
  suspend fun setEffort(agentId: String, level: String?)
  suspend fun setSessionClaudeAccount(sessionId: String, accountId: String?, agentId: String)

  suspend fun loadCapabilities(agentId: String)
  suspend fun loadQueue(agentId: String)
  suspend fun loadStartOptions(sessionId: String, runnerId: String?)
  suspend fun loadSessions(repoRoot: String)
  suspend fun loadRunners()
  suspend fun refreshClaudeAccounts()
  suspend fun listFiles(sessionId: String): List<String>
  suspend fun resolveMentionPath(sessionId: String, query: String): RemoteMentionPathResult?
  /** The teammates `@` can bring into a chat: every one, paused or not, or none while teammates are off. */
  suspend fun mentionableTeammates(): List<Teammate> = emptyList()
  /**
   * Where the session's agent finds an attached file once uploaded; null after reporting why it
   * couldn't be. Past the cap it's refused by `size` alone, so `read` is never called.
   */
  suspend fun hostPath(name: String, size: Long, read: () -> ByteArray?, sessionId: String?): String?

  suspend fun limitHandoffAccounts(agentId: String): List<LimitHandoffAccount>
  /** Throws the host's reason. */
  suspend fun handoffAgent(agentId: String, accountId: String)
  /** Throws the host's reason. */
  suspend fun continueOnRunner(agentId: String, runnerId: String): RemoteAgentStatus
  /** Throws the host's reason; a forgotten agent, or an older host's, comes back under a new id. */
  suspend fun resumeAgent(agentId: String, via: ResumeVia): RemoteAgentStatus
  /** A fresh agent in the stopped one's session; throws the host's reason. */
  suspend fun replaceStoppedAgent(agentId: String): RemoteAgentStatus
  suspend fun askSide(agentId: String, question: String)
  suspend fun sendSideToAgent(agentId: String, id: String)
  fun clearSideQuestions(agentId: String)

  /** Linked projects the session could span but doesn't yet. */
  fun crossProjectCandidates(sessionId: String, linked: List<String>): List<RemoteProject> = emptyList()
  /** The repositories that failed, or null when nothing was added (already reported). */
  suspend fun makeCrossProject(sessionId: String, repoRoots: List<String>): List<CrossProjectFailure>? = null

  /** The "Star Argus on GitHub" card is due. */
  val starPromptDue: StateFlow<Boolean> get() = MutableStateFlow(false)
  /** Null when the host couldn't be reached. */
  suspend fun respondStarPrompt(action: StarPromptAction): StarPromptResponse? = null

  // Shared drafts (spec/composites/shared-drafts.md): each call answers with the host's draft and
  // throws on failure. A host without them throws what [isUnsupported] recognises; so does a fake.

  /** `agent.composer_draft` changes for every agent. */
  val composerDraftChanges: Flow<ComposerDraftChange> get() = emptyFlow()
  /** The connection came back (or first came up). */
  val reconnects: Flow<Unit> get() = emptyFlow()
  /** The host runs an Argus without shared drafts: the composer stays local, quietly. */
  fun isUnsupported(error: Throwable): Boolean = error is ComposerDraftsUnsupported
  suspend fun draftGet(agentId: String): ComposerDraft = throw ComposerDraftsUnsupported()
  suspend fun draftSetText(agentId: String, text: String, origin: String): ComposerDraft = throw ComposerDraftsUnsupported()
  suspend fun draftAddImages(agentId: String, images: List<ComposerDraftImage>, origin: String): ComposerDraft =
    throw ComposerDraftsUnsupported()
  suspend fun draftRemoveImage(agentId: String, imageId: String, origin: String): ComposerDraft = throw ComposerDraftsUnsupported()
  suspend fun draftSetImageEdits(agentId: String, imageId: String, edits: ComposerDraftImageEdits?, origin: String): ComposerDraft =
    throw ComposerDraftsUnsupported()
  suspend fun draftSetElements(agentId: String, elements: List<ComposerDraftElement>, origin: String): ComposerDraft =
    throw ComposerDraftsUnsupported()
  /** Not on a send: the host clears the draft itself when it accepts the message. */
  suspend fun draftClear(agentId: String, origin: String): Unit = throw ComposerDraftsUnsupported()

  companion object {
    /** One gateway frame carries the upload: `MAX_BASE64_UPLOAD_BYTES` on the host. */
    const val MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024
  }
}

/** A host (or fake) with no shared drafts. */
class ComposerDraftsUnsupported : Exception("Shared drafts aren't supported by this host.")

fun HostStore.asComposerHost(): ComposerHost = HostComposerHost(this)

/** `HostStore` as a [ComposerHost]; the few calls no core extension has yet go straight to the backend. */
private class HostComposerHost(private val host: HostStore) : ComposerHost {
  override fun crossProjectCandidates(sessionId: String, linked: List<String>) = host.crossProjectCandidates(sessionId, linked)
  override suspend fun makeCrossProject(sessionId: String, repoRoots: List<String>) = host.makeCrossProject(sessionId, repoRoots)
  override val starPromptDue get() = host.starPromptDue
  override suspend fun respondStarPrompt(action: StarPromptAction) = host.respondStarPrompt(action)
  /** Fetched by [refreshClaudeAccounts] until the account store's port owns the list. */
  private val fetchedAccounts = MutableStateFlow<List<RemoteClaudeAccount>?>(null)
  private val fetchedActive = MutableStateFlow<String?>(null)
  private val accountPins = MutableStateFlow(emptyMap<String, String?>())

  override val statusByAgent get() = host.statusByAgent
  override val capabilitiesByAgent get() = host.capabilitiesByAgent
  override val startOptionsBySession get() = host.startOptionsBySession
  override val followUpsByAgent get() = host.followUpsByAgent
  override val effortByAgent get() = host.effortByAgent
  override val claudeAccounts: StateFlow<List<RemoteClaudeAccount>?>
    get() = if (host.claudeAccounts.value != null) host.claudeAccounts else fetchedAccounts.asStateFlow()
  override val activeClaudeAccountId: StateFlow<String?>
    get() = if (host.claudeAccounts.value != null) host.activeClaudeAccountId else fetchedActive.asStateFlow()
  override val projects get() = host.projects
  override val runners get() = host.runners
  override val sessionsByRepo get() = host.sessionsByRepo
  override val sideQuestionsByAgent get() = host.sideQuestionsByAgent
  override val observed: List<StateFlow<*>> = listOf(
    host.statusByAgent, host.capabilitiesByAgent, host.startOptionsBySession, host.followUpsByAgent, host.effortByAgent,
    host.claudeAccounts, host.activeClaudeAccountId, host.projects, host.runners, host.sessionsByRepo,
    host.sideQuestionsByAgent, host.messagesByAgent, host.optimisticByAgent, host.capabilities, host.prompts, host.answered,
    fetchedAccounts, fetchedActive, accountPins,
  )
  override val hasControl get() = host.hasControl

  override fun claudeAccountId(sessionId: String): String? {
    if (sessionId in accountPins.value) return accountPins.value[sessionId]
    return host.sessionsByRepo.value.values.flatten().firstOrNull { it.id == sessionId }?.claudeAccountId
  }
  override fun repoRoot(sessionId: String) = host.repoRoot(forSessionId = sessionId)
  override fun visibleMessages(key: String) = host.visibleMessages(key)
  override fun pendingCalls(agentKey: String, messages: List<RemoteMessage>) = PendingPrompts.pendingCalls(
    agentKey, messages, host.prompts.value.keys, host.answered.value, host.statusByAgent.value[agentKey]?.status,
  )
  override fun lastKnownModels(runnerId: String?) = host.lastKnownModels(runnerId)
  override fun supportsSideQuestion(agentId: String) = host.supportsSideQuestion(agentId)
  override fun continueRunners(agentId: String) = host.continueRunners(agentId)
  override fun describe(error: Throwable) = HostStore.describe(error)

  override suspend fun sendMessage(
    agentId: String,
    message: String,
    images: List<RemoteImageAttachment>,
    displayText: String?,
    quote: MessageQuote?,
  ) = host.sendMessage(agentId, message, images, displayText, quote = quote)
  override suspend fun queueMessage(agentId: String, message: String, images: List<RemoteImageAttachment>, displayText: String, quote: MessageQuote?) =
    host.queueMessage(agentId, message, images, displayText, quote)
  override suspend fun interrupt(agentId: String) = host.interrupt(agentId)
  override suspend fun respond(agentId: String, toolUseId: String, decision: String) = host.respond(agentId, toolUseId, decision)
  override suspend fun dismissLimitResume(agentId: String) = host.dismissLimitResume(agentId)
  override suspend fun setModel(agentId: String, model: String) = host.setModel(agentId, model)
  override suspend fun switchRunner(agentId: String, runnerId: String, model: String?): Boolean? = try {
    host.switchRunner(agentId, runnerId, model)
  } catch (error: Exception) {
    host.report(error, "agent:switch_runner")
    null
  }
  override suspend fun setPermissionMode(agentId: String, mode: RemotePermissionMode) = host.setPermissionMode(agentId, mode)
  override suspend fun setEffort(agentId: String, level: String?) = host.setEffort(agentId, level)

  override suspend fun setSessionClaudeAccount(sessionId: String, accountId: String?, agentId: String) {
    val backend = host.backend ?: return
    try {
      // `account_id` encodes an explicit null: nil means "follow the active account".
      backend.request(Methods.AgentsSetClaudeAccount, MethodsTypes.AgentsSetClaudeAccountParams(agentId, accountId))
      // Nothing re-broadcasts the session list on this write.
      accountPins.value = accountPins.value + (sessionId to accountId)
    } catch (error: Exception) {
      host.report(error, "claude_accounts")
    }
  }

  override suspend fun loadCapabilities(agentId: String) = host.loadCapabilities(agentId)
  override suspend fun loadQueue(agentId: String) = host.loadQueue(agentId)
  override suspend fun loadStartOptions(sessionId: String, runnerId: String?) = host.loadStartOptions(sessionId, runnerId)
  override suspend fun loadSessions(repoRoot: String) = host.loadSessions(repoRoot)
  override suspend fun loadRunners() = host.loadRunners()

  override suspend fun refreshClaudeAccounts() {
    val backend = host.backend ?: return
    val result = runCatching { backend.request(Methods.ClaudeAccountsList, MethodsTypes.ClaudeAccountsListParams()) }.getOrNull() ?: return
    fetchedAccounts.value = result.accounts
    fetchedActive.value = result.activeId
  }

  override suspend fun listFiles(sessionId: String) = host.listFiles(sessionId)
  override suspend fun resolveMentionPath(sessionId: String, query: String) = host.resolveMentionPath(sessionId, query)

  override suspend fun mentionableTeammates(): List<Teammate> {
    val backend = host.backend ?: return emptyList()
    val result = runCatching { backend.request(Methods.TeammatesList, MethodsTypes.TeammatesListParams()) }.getOrNull()
    if (result == null || result.enabled == false) return emptyList()
    return result.teammates.map { it.teammate }
  }

  override suspend fun hostPath(name: String, size: Long, read: () -> ByteArray?, sessionId: String?): String? {
    val tooBig = "$name is too big to send (${ComposerHost.MAX_ATTACHMENT_BYTES / 1024 / 1024} MB at most)."
    if (size > ComposerHost.MAX_ATTACHMENT_BYTES) return null.also { host.showError(tooBig) }
    val backend = host.backend
    if (sessionId == null || backend == null) return null.also { host.showError("$name couldn't be sent: not connected.") }
    val bytes = withContext(Dispatchers.IO) { read() } ?: return null.also { host.showError("$name couldn't be read.") }
    if (bytes.size > ComposerHost.MAX_ATTACHMENT_BYTES) return null.also { host.showError(tooBig) }
    return try {
      backend.request(
        Methods.SessionsUploadAttachment,
        MethodsTypes.SessionsUploadAttachmentParams(sessionId, name, Base64.getEncoder().encodeToString(bytes)),
      ).relativePath
    } catch (error: Exception) {
      host.showError("$name: ${HostStore.describe(error)}")
      null
    }
  }

  override suspend fun limitHandoffAccounts(agentId: String) = host.limitHandoffAccounts(agentId)
  override suspend fun handoffAgent(agentId: String, accountId: String) = host.handoffAgent(agentId, accountId)
  override suspend fun continueOnRunner(agentId: String, runnerId: String) =
    host.continueOnRunner(agentId, runnerId, ContinueSource.LimitCard)
  override suspend fun resumeAgent(agentId: String, via: ResumeVia) = host.resumeAgent(agentId, via)
  override suspend fun replaceStoppedAgent(agentId: String) = host.replaceStoppedAgent(agentId)
  override suspend fun askSide(agentId: String, question: String) = host.askSide(agentId, question)
  override suspend fun sendSideToAgent(agentId: String, id: String) = host.sendSideToAgent(agentId, id)
  override fun clearSideQuestions(agentId: String) = host.clearSideQuestions(agentId)

  override val composerDraftChanges get() = host.composerDraftChanges
  override val reconnects get() = host.reconnects
  override fun isUnsupported(error: Throwable) = HostStore.unsupportedMethod(error) != null || error is ComposerDraftsUnsupported
  private fun writer(origin: String) = DraftWriter(origin, composerDraftClient)
  override suspend fun draftGet(agentId: String) = host.getComposerDraft(agentId)
  override suspend fun draftSetText(agentId: String, text: String, origin: String) = host.setComposerDraftText(agentId, text, writer(origin))
  override suspend fun draftAddImages(agentId: String, images: List<ComposerDraftImage>, origin: String) =
    host.addComposerDraftImages(agentId, images, writer(origin))
  override suspend fun draftRemoveImage(agentId: String, imageId: String, origin: String) =
    host.removeComposerDraftImage(agentId, imageId, writer(origin))
  override suspend fun draftSetImageEdits(agentId: String, imageId: String, edits: ComposerDraftImageEdits?, origin: String) =
    host.setComposerDraftImageEdits(agentId, imageId, edits, writer(origin))
  override suspend fun draftSetElements(agentId: String, elements: List<ComposerDraftElement>, origin: String) =
    host.setComposerDraftElements(agentId, elements, writer(origin))
  override suspend fun draftClear(agentId: String, origin: String) = host.clearComposerDraft(agentId, writer(origin))
}
