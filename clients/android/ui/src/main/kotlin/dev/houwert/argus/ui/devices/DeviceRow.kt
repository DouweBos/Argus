package dev.houwert.argus.ui.devices

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.Badge
import dev.houwert.argus.ui.components.ListRow
import dev.houwert.argus.ui.components.StatusDot
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.Tone

/**
 * One device in a list: running or not, its name, the runtime it boots, whether it streams and
 * whether it's a phone on Wi-Fi, and a trailing control (Boot on a shut-down one).
 */
@Composable
fun DeviceRow(
  name: String,
  detail: String,
  booted: Boolean,
  isTv: Boolean,
  live: Boolean,
  modifier: Modifier = Modifier,
  booting: Boolean = false,
  wireless: Boolean = false,
  onClick: (() -> Unit)? = null,
  action: (@Composable RowScope.() -> Unit)? = null,
) {
  val theme = ArgusTheme.colors
  ListRow(
    title = name,
    subtitle = detail,
    modifier = modifier,
    onClick = onClick,
    leading = {
      Box(Modifier.size(28.dp), contentAlignment = Alignment.Center) {
        Icon(if (isTv) Icon.tv else Icon.devices, null, Modifier.size(22.dp), tint = if (booted) theme.text else theme.textMuted)
        StatusDot(
          when {
            booted -> Tone.Success
            booting -> Tone.Warning
            else -> Tone.Muted
          },
          Modifier.align(Alignment.BottomEnd).offset(x = 4.dp, y = 3.dp).background(theme.bgSecondary, CircleShape).padding(2.dp),
          pulse = booting,
          contentDescription = when {
            booted -> "Running"
            booting -> "Booting"
            else -> "Stopped"
          },
        )
      }
    },
    trailing = {
      if (wireless) Icon(Icon.wirelessPhone, "Wi-Fi", Modifier.size(16.dp), tint = theme.textMuted)
      if (live) Badge("Live", tone = Tone.Success)
      action?.invoke(this)
    },
  )
}
