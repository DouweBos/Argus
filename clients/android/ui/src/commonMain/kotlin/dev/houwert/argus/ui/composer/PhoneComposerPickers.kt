package dev.houwert.argus.ui.composer

import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.ui.components.FlowRow
import dev.houwert.argus.ui.components.PickerOption
import dev.houwert.argus.ui.components.PickerSheet
import dev.houwert.argus.ui.icons.Icon
import dev.houwert.argus.ui.theme.ArgusTheme

/** Which sheet the phone composer's pill row has open. */
enum class PhoneComposerPicker { Model, Mode, Project, SideQuestion }

/**
 * The pills along the composer's foot: runner-and-model and permission mode open a picker sheet;
 * linked projects and side questions open theirs, and the overflow drops a menu. They wrap rather
 * than ever cut one off. [modelPill] replaces the model pill, e.g. with one that floats its own panel.
 */
@Composable
fun PhoneComposerPills(
  composer: ComposerModel,
  modifier: Modifier = Modifier,
  modelPill: (@Composable () -> Unit)? = null,
  onPick: (PhoneComposerPicker) -> Unit,
) {
  composer.observe()
  val enabled = composer.isEnabled
  val asked = composer.host.sideQuestionsByAgent.value[composer.agentId]?.size ?: 0
  val linked = composer.linkedProjects.value.size
  FlowRow(modifier, spacing = 2.dp, rowSpacing = 0.dp, packed = true) {
    if (modelPill != null) modelPill() else ComposerModelPill(composer) { onPick(PhoneComposerPicker.Model) }
    val mode = composer.permissionMode
    ComposerPillLabel(
      Icon.lock, "Permission mode: ${ComposerPermissionMode.label(mode)}", title = ComposerPermissionMode.label(mode),
      accent = mode != dev.houwert.argus.kit.protocol.generated.RemotePermissionMode.auto, chevron = false, enabled = enabled,
    ) { onPick(PhoneComposerPicker.Mode) }
    ComposerPillLabel(
      Icon.link, if (linked == 0) "Link project" else "$linked linked", title = if (linked == 0) null else "$linked linked",
      accent = linked > 0, chevron = false, enabled = enabled,
    ) { onPick(PhoneComposerPicker.Project) }
    if (composer.hasConversation && composer.host.supportsSideQuestion(composer.agentId)) {
      ComposerPillLabel(
        Icon.sideQuestion, "Side question", title = if (asked == 0) null else "$asked", accent = asked > 0, chevron = false,
        enabled = enabled,
      ) { onPick(PhoneComposerPicker.SideQuestion) }
    }
    if (composer.offersAccounts) ComposerOverflowMenu(composer)
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PhoneComposerPickerSheet(composer: ComposerModel, which: PhoneComposerPicker, onDismiss: () -> Unit) {
  composer.observe()
  when (which) {
    PhoneComposerPicker.Model -> dev.houwert.argus.ui.platform.ChoiceSheet(onDismiss) { PhoneModelPicker(composer, onDismiss) }
    PhoneComposerPicker.Mode -> PickerSheet(
      "Permission mode",
      ComposerPermissionMode.order.map { PickerOption(it, ComposerPermissionMode.label(it), ComposerPermissionMode.description(it)) },
      setOf(composer.permissionMode),
      { composer.setPermissionMode(it) }, onDismiss,
    )
    PhoneComposerPicker.Project -> PickerSheet(
      "Linked projects",
      composer.linkableProjects.map { PickerOption(it.repoRoot, it.name, it.repoRoot) },
      composer.linkedProjects.value.toSet(),
      { composer.toggleLink(it) }, onDismiss,
      multi = true,
      emptyMessage = "No other projects",
    )
    PhoneComposerPicker.SideQuestion -> dev.houwert.argus.ui.platform.ChoiceSheet(onDismiss, fullHeight = true) {
      SideQuestionPanel(
        composer.host, composer.agentId, Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp).navigationBarsPadding(),
      ) { composer.onAffordance?.invoke(ChatInputAffordance.SideAnswerSent) }
    }
  }
}

/** The sheet's picker; Effort takes the sheet's place, with a way back. */
@Composable
private fun PhoneModelPicker(composer: ComposerModel, onDismiss: () -> Unit) {
  var effort by remember(composer) { mutableStateOf(false) }
  Column(Modifier.padding(horizontal = 10.dp).padding(bottom = 12.dp).navigationBarsPadding()) {
    if (!effort) {
      ModelPickerPanel(composer, onDismiss, listMaxHeight = 420.dp, onEffort = { effort = true })
    } else {
      ModelPickerSubpageHeader("Effort") { effort = false }
      EffortLevelList(composer, onDismiss)
    }
  }
}
