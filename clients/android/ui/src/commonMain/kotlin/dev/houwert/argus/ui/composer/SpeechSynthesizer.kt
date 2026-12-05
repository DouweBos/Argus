package dev.houwert.argus.ui.composer

/** Text to speech, on the device. */
interface SpeechSynthesizer {
  /** Returns once the text has been spoken or [stop] cut it off. */
  suspend fun speak(text: String, settings: VoiceSettings)
  fun stop()
}
