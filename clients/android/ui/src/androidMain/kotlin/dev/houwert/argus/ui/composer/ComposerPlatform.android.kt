package dev.houwert.argus.ui.composer

import androidx.compose.runtime.Composable
import dev.houwert.argus.kit.protocol.generated.ComposerDraftClient

@Composable
actual fun rememberPlatformDictation(): ((handsFree: Boolean) -> DictationEngine)? = rememberRecognizerDictation()

@Composable
actual fun rememberPlatformVoice(): VoiceEnvironment? = rememberVoiceEnvironment()

internal actual val composerDraftClient: ComposerDraftClient = ComposerDraftClient.android
