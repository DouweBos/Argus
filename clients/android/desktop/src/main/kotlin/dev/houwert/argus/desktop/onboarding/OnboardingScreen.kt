package dev.houwert.argus.desktop.onboarding

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.ArgusRoute
import dev.houwert.argus.desktop.DesktopConfig
import dev.houwert.argus.desktop.DesktopModel
import dev.houwert.argus.desktopkit.host.HostSupervisor
import dev.houwert.argus.kit.protocol.generated.PrereqId
import dev.houwert.argus.kit.protocol.generated.PrereqResult
import dev.houwert.argus.kit.protocol.generated.PrereqStatus
import dev.houwert.argus.ui.components.Btn
import dev.houwert.argus.ui.components.ButtonTone
import dev.houwert.argus.ui.components.SettingsGroup
import dev.houwert.argus.ui.components.SettingsLinkRow
import dev.houwert.argus.ui.components.SettingsPage
import dev.houwert.argus.ui.components.SettingsRow
import dev.houwert.argus.ui.components.ThemedTextField
import dev.houwert.argus.ui.icons.Icon as ArgusIcon
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont
import kotlinx.coroutines.launch

/** `/onboarding`: what Argus needs on this computer, each with its fix, then the first project. */
@Composable
fun OnboardingScreen(model: DesktopModel) {
  val theme = ArgusTheme.colors
  val prereqs = remember { PrereqModel(model.host) }
  val results by prereqs.results.collectAsState()
  val fixing by prereqs.fixing.collectAsState()
  val fixError by prereqs.fixError.collectAsState()
  val hostState by model.supervisor.state.collectAsState()
  val scope = rememberCoroutineScope()
  var adding by remember { mutableStateOf(false) }
  var addError by remember { mutableStateOf<String?>(null) }
  DisposableEffect(prereqs) { onDispose { prereqs.close() } }
  LaunchedEffect(prereqs) { prereqs.run() }

  SettingsPage {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
      Text("Set up Argus", color = theme.text, style = ArgusTheme.typography.title2)
      Text("Check what Argus needs on this computer, then add the project you want agents to work in.", color = theme.textSecondary, style = argusFont(14))
    }
    SettingsGroup(title = "What Argus needs", footer = fixError) {
      val node = hostState == HostSupervisor.State.Running || hostState is HostSupervisor.State.Attached
      CheckRow(
        "Node.js",
        if (node) PrereqStatus.pass else PrereqStatus.fail,
        if (node) (if (DesktopConfig.isDev) "From your PATH" else "Comes with Argus") else "Argus's host couldn't start. Install Node.js 24 or reinstall Argus.",
      ) { if (!node) Btn("Get Node.js", tone = ButtonTone.Ghost, small = true, hugs = true) { model.openExternal("https://nodejs.org/") } }
      for (id in PrereqModel.CORE) {
        val result = results[id]
        CheckRow(PrereqModel.title(id), result?.status, result?.message ?: result?.detail) {
          CheckAction(model, prereqs, id, result, fixing == id)
        }
      }
    }
    SettingsGroup(title = "Add a project", footer = addError) {
      SettingsLinkRow("Add a Folder", icon = ArgusIcon.folder, value = if (adding) "Adding" else null) {
        scope.launch {
          adding = true
          addError = model.chooseAndAddProject()
          adding = false
        }
      }
      SettingsLinkRow("Clone a Repository", icon = ArgusIcon.cloneRepository) { model.navigate(ArgusRoute.CloneRepository) }
      SettingsLinkRow("Start from a Blueprint", icon = ArgusIcon.blueprint) { model.navigate(ArgusRoute.NewProject()) }
    }
  }
}

/** One check: its state, what it found, and what to do about it. */
@Composable
private fun CheckRow(title: String, status: PrereqStatus?, detail: String?, action: @Composable () -> Unit) {
  val theme = ArgusTheme.colors
  SettingsRow(title, description = detail) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
      action()
      Box(Modifier.size(18.dp), contentAlignment = Alignment.Center) {
        when (status) {
          null, PrereqStatus.running -> CircularProgressIndicator(Modifier.size(14.dp), color = theme.textMuted, strokeWidth = 2.dp)
          PrereqStatus.pass -> Icon(ArgusIcon.check, "Ready", Modifier.size(16.dp), tint = theme.success)
          PrereqStatus.skipped -> Icon(ArgusIcon.check, "Not needed", Modifier.size(16.dp), tint = theme.textMuted)
          PrereqStatus.warn -> Icon(ArgusIcon.warning, "Needs a look", Modifier.size(16.dp), tint = theme.warning)
          else -> Icon(ArgusIcon.warning, "Missing", Modifier.size(16.dp), tint = theme.error)
        }
      }
    }
  }
}

@Composable
private fun CheckAction(model: DesktopModel, prereqs: PrereqModel, id: PrereqId, result: PrereqResult?, fixing: Boolean) {
  val scope = rememberCoroutineScope()
  val status = result?.status ?: return
  if (status == PrereqStatus.pass || status == PrereqStatus.running || status == PrereqStatus.skipped) return
  when {
    id == PrereqId.gitIdentity -> GitIdentityFix(fixing) { name, email -> scope.launch { prereqs.fix(id, name, email) } }
    id == PrereqId.claudeAuth -> Btn("Sign In", tone = ButtonTone.Ghost, small = true, hugs = true) { model.navigate(ArgusRoute.Settings("accounts")) }
    result.fixable == true -> Btn(if (fixing) "Fixing" else "Fix", small = true, hugs = true, enabled = !fixing) { scope.launch { prereqs.fix(id) } }
    else -> PrereqModel.installUrl(id)?.let { url ->
      Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Btn("Install", tone = ButtonTone.Ghost, small = true, hugs = true) { model.openExternal(url) }
        Btn("Check Again", tone = ButtonTone.Ghost, small = true, hugs = true) { scope.launch { prereqs.run(listOf(id)) } }
      }
    }
  }
}

@Composable
private fun GitIdentityFix(fixing: Boolean, save: (String, String) -> Unit) {
  var name by remember { mutableStateOf("") }
  var email by remember { mutableStateOf("") }
  Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    Box(Modifier.width(140.dp)) { ThemedTextField(name, { name = it }, "Name", Modifier.fillMaxWidth()) }
    Box(Modifier.width(180.dp)) { ThemedTextField(email, { email = it }, "Email", Modifier.fillMaxWidth()) }
    Btn(if (fixing) "Saving" else "Save", small = true, hugs = true, enabled = !fixing && name.isNotBlank() && email.isNotBlank()) { save(name.trim(), email.trim()) }
  }
}
