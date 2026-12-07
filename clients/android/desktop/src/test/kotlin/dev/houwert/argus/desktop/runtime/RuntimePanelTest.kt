package dev.houwert.argus.desktop.runtime

import kotlin.test.Test
import kotlin.test.assertEquals

class RuntimePanelTest {
  @Test fun aRunsPortsComeFromItsPortVariables() {
    assertEquals(listOf(3000, 8081), ports(listOf("PORT" to "3000", "METRO_PORT" to "8081", "HOST" to "0.0.0.0", "API_PORT" to "3000", "BAD_PORT" to "99999")))
  }
}
