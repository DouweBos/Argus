package dev.houwert.argus.desktop.project

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import dev.houwert.argus.core.stores.HostStore
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.Loading
import dev.houwert.argus.ui.components.SettingsNavItem
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/**
 * A project's settings over the window, the Mac's sheet: its `.argus.json` as this computer
 * runs it, section by section, and the personal branch prefix. [saved] gets the edited key count.
 */
@Composable
fun ProjectSettingsSheet(host: HostStore, repoRoot: String, saved: (changed: Int, personal: Boolean) -> Unit, onDismiss: () -> Unit) {
  val theme = ArgusTheme.colors
  val model = remember(repoRoot) { ProjectSettingsModel(host, repoRoot) }
  val loaded by model.loaded.collectAsState()
  val error by model.error.collectAsState()
  var section by remember { mutableStateOf(ProjectSection.Setup) }
  var saving by remember { mutableStateOf(false) }
  val scope = rememberCoroutineScope()
  val name = repoRoot.trimEnd('/', '\\').substringAfterLast('/').substringAfterLast('\\')
  LaunchedEffect(model) { model.load() }
  val shape = RoundedCornerShape(12.dp)
  Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
    Column(Modifier.size(860.dp, 640.dp).clip(shape).background(theme.bg).border(1.dp, theme.border, shape)) {
      Text("$name Settings", Modifier.padding(start = 20.dp, top = 16.dp, bottom = 12.dp), color = theme.text, style = argusFont(18, FontWeight.SemiBold))
      HorizontalDivider(color = theme.borderSubtle)
      Row(Modifier.weight(1f).fillMaxWidth()) {
        Column(Modifier.width(200.dp).fillMaxHeight().background(theme.sidebar).padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
          for (entry in ProjectSection.entries) SettingsNavItem(entry.title, entry.icon, entry == section) { section = entry }
        }
        Box(Modifier.weight(1f).fillMaxHeight()) {
          if (!loaded) Loading("Loading settings") else androidx.compose.runtime.key(section) { SettingsPage { ProjectSectionContent(model, section) } }
        }
      }
      HorizontalDivider(color = theme.borderSubtle)
      Row(Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
          error ?: if (model.repoFile) "Saved on this computer, over the project's checked-in .argus.json." else "Saved on this computer.",
          Modifier.weight(1f), color = if (error != null) theme.error else theme.textMuted, style = argusFont(12), maxLines = 2,
        )
        Btn("Cancel", tone = ButtonTone.Ghost, small = true, hugs = true, onClick = onDismiss)
        Btn(if (saving) "Saving" else "Save", small = true, hugs = true, enabled = loaded && !saving) {
          saving = true
          scope.launch {
            val personal = model.branchPrefix.value.isNotBlank()
            val changed = model.save()
            saving = false
            if (changed != null) {
              saved(changed, personal)
              onDismiss()
            }
          }
        }
      }
    }
  }
}
