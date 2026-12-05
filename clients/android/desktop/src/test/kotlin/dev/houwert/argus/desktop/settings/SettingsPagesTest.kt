package dev.houwert.argus.desktop.settings

import dev.houwert.argus.kit.protocol.generated.AppSettings
import dev.houwert.argus.ui.theme.ThemePreference
import kotlin.test.Test
import kotlin.test.assertEquals

class SettingsPagesTest {
  @Test
  fun pagesReadTheirRouteNames() {
    assertEquals(DesktopSettingsPage.DeviceHosts, DesktopSettingsPage.of("device_hosts"))
    assertEquals(DesktopSettingsPage.Accounts, DesktopSettingsPage.of("accounts"))
    assertEquals(DesktopSettingsPage.General, DesktopSettingsPage.of("nope"))
    assertEquals(DesktopSettingsPage.General, DesktopSettingsPage.of(null))
  }

  @Test
  fun theHostsThemeRoundTrips() {
    for (theme in ThemePreference.entries) {
      assertEquals(theme, AppSettingsModel.theme(AppSettings(theme = AppSettingsModel.wire(theme))))
    }
    assertEquals(ThemePreference.System, AppSettingsModel.theme(null))
  }
}
