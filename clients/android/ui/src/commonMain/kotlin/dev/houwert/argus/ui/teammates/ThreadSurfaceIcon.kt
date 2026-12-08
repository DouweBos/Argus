package dev.houwert.argus.ui.teammates

import androidx.compose.ui.graphics.vector.ImageVector
import dev.houwert.argus.kit.protocol.generated.TeammateThreadSurface
import dev.houwert.argus.ui.icons.Icon

/** Where an outside conversation came from; none for one started in Argus. */
fun threadSurfaceIcon(surface: TeammateThreadSurface): ImageVector? = when (surface) {
  TeammateThreadSurface.slack -> Icon.slack
  TeammateThreadSurface.linear -> Icon.issue
  TeammateThreadSurface.handoff -> Icon.person
  else -> null
}
