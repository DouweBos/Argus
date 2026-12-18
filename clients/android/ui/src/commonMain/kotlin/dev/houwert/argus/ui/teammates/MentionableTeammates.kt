package dev.houwert.argus.ui.teammates

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.houwert.argus.core.stores.TeammatesStore
import dev.houwert.argus.core.transcript.TeammateMentions

/**
 * The teammates whose `@handle` draws as a pill in chat, by handle, for `LocalMentionableTeammates`.
 * Reads the teammates list once if nothing has yet (spec/composites/teammate-mentions.md).
 */
@Composable
fun rememberMentionableTeammates(store: TeammatesStore): Map<String, TeammateMentions.Target> {
  val loaded by store.loaded.collectAsState()
  LaunchedEffect(store, loaded) { if (!loaded) store.refresh() }
  val targets by store.mentionTargets.collectAsState(emptyMap())
  return targets
}
