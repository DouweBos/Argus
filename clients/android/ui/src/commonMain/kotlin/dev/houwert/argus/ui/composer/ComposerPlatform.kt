package dev.houwert.argus.ui.composer

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.houwert.argus.kit.protocol.generated.ComposerDraftClient
import dev.houwert.argus.kit.protocol.generated.RemoteAgentStatus

/**
 * The composer card: attachments, the field, and the agent's settings beside attach and send.
 * The phone's on Android; the desktop draws its own.
 */
@Composable
expect fun PhoneChatInputView(
  composer: ComposerModel,
  modifier: Modifier = Modifier,
  redirect: ComposerStarter? = null,
  footer: (@Composable () -> Unit)? = null,
  typing: ComposerTyping? = null,
  onOpenContinuedAgent: ((RemoteAgentStatus) -> Unit)? = null,
  simple: Boolean = false,
  placeholder: String? = null,
  /** Start New Agent's agent, which takes the stopped one's tab. */
  onReplacedAgent: ((RemoteAgentStatus) -> Unit)? = null,
)

/** Dictation into the draft; null where the platform has no recognizer. */
@Composable
expect fun rememberPlatformDictation(): ((handsFree: Boolean) -> DictationEngine)?

/** Speech and foreground state for voice mode; null where the platform has no speech. */
@Composable
expect fun rememberPlatformVoice(): VoiceEnvironment?

/** Names this device in a shared draft write: `android`, or `windows`/`linux` on the desktop app. */
internal expect val composerDraftClient: ComposerDraftClient
