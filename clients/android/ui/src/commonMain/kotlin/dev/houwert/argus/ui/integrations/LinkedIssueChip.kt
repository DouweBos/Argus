package dev.houwert.argus.ui.integrations

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import dev.houwert.argus.kit.protocol.generated.LinkedIssue
import dev.houwert.argus.kit.protocol.generated.LinkedIssueSource
import dev.houwert.argus.ui.components.Chip
import dev.houwert.argus.ui.icons.Icon

/** The issue a session was started from; a Linear one opens in the app with [onOpen], anything else at its link. */
@Composable
fun LinkedIssueChip(issue: LinkedIssue, modifier: Modifier = Modifier, onOpen: (() -> Unit)? = null) {
  val uri = LocalUriHandler.current
  Chip(
    "${issue.identifier} ${issue.title}", modifier, icon = Icon.issue,
    contentDescription = "Open ${issue.identifier}",
    onClick = onOpen.takeIf { issue.source == LinkedIssueSource.linear } ?: { runCatching { uri.openUri(issue.url) }; Unit },
  )
}
