package dev.houwert.argus.ui.composer

import androidx.compose.runtime.Composable

@Composable
actual fun rememberPlatformDictation(): ((handsFree: Boolean) -> DictationEngine)? = rememberRecognizerDictation()

@Composable
actual fun rememberPlatformVoice(): VoiceEnvironment? = rememberVoiceEnvironment()
