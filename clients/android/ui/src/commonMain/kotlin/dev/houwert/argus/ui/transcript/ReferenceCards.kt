package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.core.routing.EntityReference
import dev.houwert.argus.core.routing.WatchedCi
import dev.houwert.argus.kit.protocol.generated.CiCardSource
import dev.houwert.argus.ui.components.Card
import dev.houwert.argus.ui.components.argusClickable
import dev.houwert.argus.ui.components.rememberInteraction
import dev.houwert.argus.ui.theme.ArgusMetrics
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** What one reference's card shows; the app resolves it from what its stores hold, live. */
sealed interface ReferenceCardState {
  data object Loading : ReferenceCardState
  data object Gone : ReferenceCardState
  /** Nothing to draw, not even a row: the pill says it all (a scoped grant that can't read Actions). */
  data object None : ReferenceCardState
  /**
   * The card's body, handed the reference's opener. [framed] wraps it in a tappable card; a card
   * with its own chrome and actions (a proposal's) draws its own and opens through [content]'s opener.
   * [openPath] opens somewhere more specific than the link (a pull request's Checks tab).
   */
  class Loaded(
    val framed: Boolean = true,
    val openPath: String? = null,
    val content: @Composable (open: () -> Unit) -> Unit,
  ) : ReferenceCardState
}

/** Looks a reference's entity up by id; the app provides it from its stores. Handed the link's text too. */
@Stable
class ReferenceCardResolver(val resolve: @Composable (EntityReference, String) -> ReferenceCardState)

/** Unset, references get no cards: pills only. */
val LocalReferenceCards = staticCompositionLocalOf<ReferenceCardResolver?> { null }

/**
 * The live card for a shell call that watches CI (`gh run watch`, `gh pr checks --watch`), drawn
 * under its tool call card; handed the transcript's session. Unset, those calls get no card.
 */
val LocalCiWatchCard = staticCompositionLocalOf<(@Composable (WatchedCi, String?) -> Unit)?> { null }

/** Where the Actions cards drawn here were linked from: a message, or a tool call watching CI. */
val LocalCiCardSource = staticCompositionLocalOf { CiCardSource.message }

/** Told the kind of each card tapped, for telemetry. */
val LocalReferenceCardOpened = staticCompositionLocalOf<(EntityLink.Kind) -> Unit> { {} }

/**
 * Live cards for the agents, sessions, proposals, pull requests, issues and runs a message links,
 * in the order it links them, each with its link's text as the fallback [Pair.second]. Six, then
 * "N more" that shows the rest in place.
 */
@Composable
fun ReferenceCards(references: List<Pair<EntityReference, String>>, modifier: Modifier = Modifier) {
  val resolver = LocalReferenceCards.current ?: return
  if (references.isEmpty()) return
  var expanded by rememberSaveable(references.map { it.first.key }) { mutableStateOf(false) }
  val shown = if (expanded) references else references.take(EntityLink.MAX_REFERENCE_CARDS)
  Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
    for ((ref, label) in shown) key(ref.key) { ReferenceCard(resolver, ref, label) }
    val hidden = references.size - shown.size
    if (hidden > 0) MoreRow(hidden) { expanded = true }
  }
}

@Composable
private fun ReferenceCard(resolver: ReferenceCardResolver, ref: EntityReference, label: String) {
  val openLink = LocalOpenEntityLink.current
  val opened = LocalReferenceCardOpened.current
  val state = resolver.resolve(ref, label)
  val open = {
    opened(ref.kind)
    openLink?.invoke(EntityLink((state as? ReferenceCardState.Loaded)?.openPath ?: ref.path, ref.kind))
    Unit
  }
  when (state) {
    ReferenceCardState.Loading -> Placeholder(ReferenceCardText.placeholderHeight(ref))
    ReferenceCardState.Gone -> GoneRow(ref.kind, label)
    ReferenceCardState.None -> Unit
    is ReferenceCardState.Loaded ->
      if (state.framed) {
        Card(onClick = open) { state.content(open) }
      } else {
        state.content(open)
      }
  }
}

@Composable
private fun Placeholder(height: Dp) {
  val shape = RoundedCornerShape(ArgusMetrics.radius)
  Box(Modifier.fillMaxWidth().height(height).background(ArgusTheme.colors.bgTertiary.copy(alpha = 0.5f), shape))
}

/** The thing is gone, or this device can't see it: its kind and the link's own words, not tappable. */
@Composable
private fun GoneRow(kind: EntityLink.Kind, label: String) {
  val theme = ArgusTheme.colors
  Row(
    Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 2.dp)
      .clearAndSetSemantics { contentDescription = "$label, no longer available" },
    horizontalArrangement = Arrangement.spacedBy(6.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(kind.icon, null, Modifier.size(13.dp), tint = theme.textMuted)
    Text(label, Modifier.weight(1f, fill = false), color = theme.textMuted, style = argusFont(12), maxLines = 1, overflow = TextOverflow.Ellipsis)
    Text("No longer available", color = theme.textMuted, style = argusFont(12))
  }
}

@Composable
private fun MoreRow(count: Int, onClick: () -> Unit) {
  val theme = ArgusTheme.colors
  Text(
    "$count more",
    Modifier.argusClickable(rememberInteraction(), shape = RoundedCornerShape(4.dp), label = "Show $count more") { onClick() }
      .padding(horizontal = 4.dp, vertical = 4.dp),
    color = theme.accent, style = argusFont(13),
  )
}

internal object ReferenceCardText {
  /** About the loaded card's height, so the transcript doesn't jump when it arrives. */
  fun placeholderHeight(ref: EntityReference): Dp = when (ref) {
    is EntityReference.Proposal -> 140.dp
    is EntityReference.CiRun -> 150.dp
    is EntityReference.Run, is EntityReference.Issue, is EntityReference.PullRequest -> 84.dp
    else -> 66.dp
  }
}
