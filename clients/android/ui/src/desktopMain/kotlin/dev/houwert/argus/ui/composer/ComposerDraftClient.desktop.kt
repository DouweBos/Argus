package dev.houwert.argus.ui.composer

import dev.houwert.argus.kit.protocol.generated.ComposerDraftClient

/** The desktop app ships for Windows and Linux; a development run on a Mac counts as Linux. */
internal actual val composerDraftClient: ComposerDraftClient =
  if (System.getProperty("os.name").orEmpty().startsWith("Windows", ignoreCase = true)) ComposerDraftClient.windows
  else ComposerDraftClient.linux
