package dev.houwert.argus.desktop.onboarding

import dev.houwert.argus.desktopkit.platform.DesktopShell
import dev.houwert.argus.kit.protocol.generated.PrereqId
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PrereqModelTest {
  @Test
  fun gitIsGitForWindowsOnWindows() {
    assertEquals("Git for Windows", PrereqModel.title(PrereqId.gitCli, DesktopShell.Os.Windows))
    assertEquals("Git", PrereqModel.title(PrereqId.gitCli, DesktopShell.Os.Linux))
    assertEquals("https://git-scm.com/download/win", PrereqModel.installUrl(PrereqId.gitCli, DesktopShell.Os.Windows))
    assertNull(PrereqModel.installUrl(PrereqId.gitIdentity))
  }
}
