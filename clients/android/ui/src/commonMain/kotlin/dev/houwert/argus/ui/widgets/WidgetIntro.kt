package dev.houwert.argus.ui.widgets

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.WidgetSize
import dev.houwert.argus.kit.protocol.generated.WidgetTemplate
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** The templates the intro's hero shows, in rows: open PRs, CI, a release, spend, crashes, a cycle. */
private val HERO_ROWS = listOf(
  listOf("agents-at-work", "prs-to-review", "ci-main", "on-call"),
  listOf("release-countdown", "agent-spend", "crash-free", "cycle-progress"),
  listOf("on-call", "cycle-progress", "prs-to-review", "ci-main"),
)

/**
 * The one-time "Make your own widgets" sheet: a tilted collage of real template widgets, Beta, the pitch in
 * three lines, then Browse templates and Not now. [onClose] is × and Not now alike.
 */
@Composable
fun WidgetIntroContent(templates: List<WidgetTemplate>, onBrowse: () -> Unit, onClose: () -> Unit, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  Column(modifier.fillMaxWidth()) {
    Box(Modifier.fillMaxWidth().height(250.dp).clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)).background(theme.bgSecondary)) {
      WidgetCollage(templates, Modifier.align(Alignment.Center))
      CloseButton(onClose, Modifier.align(Alignment.TopStart).padding(14.dp))
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
      Text(
        "Beta", Modifier.clip(CircleShape).background(theme.accentSoft).padding(horizontal = 9.dp, vertical = 3.dp),
        color = theme.accent, style = argusFont(12, FontWeight.SemiBold),
      )
      Text("Make your own widgets", color = theme.text, style = argusFont(28, FontWeight.Bold))
      Text("Put what you check every day on your Home Screen.", color = theme.textSecondary, style = argusFont(16))
      Column(Modifier.padding(top = 10.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        IntroLine(ArgusIcon.pullRequest, "Open PRs, CI on main, release countdowns")
        IntroLine(ArgusIcon.plug, "Data from GitHub, Linear, PostHog and your own scripts")
        IntroLine(ArgusIcon.palette, "Any color or layout you ask for")
      }
      Capsule("Browse templates", primary = true, onClick = onBrowse)
      Capsule("Not now", primary = false, onClick = onClose)
    }
  }
}

/** Template widgets at small size, a few rows of them tilted and clipped by the hero. */
@Composable
fun WidgetCollage(templates: List<WidgetTemplate>, modifier: Modifier = Modifier) {
  val byId = templates.associateBy { it.id }
  Column(
    modifier.wrapContentSize(unbounded = true).graphicsLayer(rotationZ = -8f),
    verticalArrangement = Arrangement.spacedBy(12.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
  ) {
    HERO_ROWS.forEachIndexed { index, ids ->
      Row(Modifier.padding(start = if (index % 2 == 1) 90.dp else 0.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        ids.mapNotNull { byId[it] }.filter { WidgetSize.small in it.sizes }.forEach { template ->
          ScaledWidget(WidgetSize.small, 0.78f) { CustomWidgetView(template.view, template.accent, WidgetSize.small) }
        }
      }
    }
  }
}

@Composable
private fun IntroLine(icon: ImageVector, text: String) {
  val theme = ArgusTheme.colors
  Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
    Icon(icon, null, Modifier.size(22.dp), tint = theme.text)
    Text(text, color = theme.text, style = argusFont(16))
  }
}

@Composable
private fun Capsule(label: String, primary: Boolean, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Box(
    Modifier.fillMaxWidth().clip(CircleShape).background(if (primary) theme.text else theme.bgTertiary)
      .argusClickable(interaction, shape = CircleShape, label = label, onClick = onClick).padding(vertical = 15.dp),
    contentAlignment = Alignment.Center,
  ) {
    Text(label, color = if (primary) theme.bg else theme.text, style = argusFont(16, FontWeight.SemiBold))
  }
}

@Composable
private fun CloseButton(onClose: () -> Unit, modifier: Modifier) {
  val theme = ArgusTheme.colors
  val interaction = rememberInteraction()
  Box(
    modifier.size(34.dp).clip(CircleShape).background(theme.surface)
      .argusClickable(interaction, shape = CircleShape, label = "Close", onClick = onClose),
    contentAlignment = Alignment.Center,
  ) {
    Icon(ArgusIcon.close, "Close", Modifier.size(18.dp), tint = theme.text)
  }
}
