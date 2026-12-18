package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Icon
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.foundation.layout.fillMaxSize
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.core.transcript.TeammateMentions
import dev.houwert.argus.kit.protocol.generated.SessionPullRequestState
import dev.houwert.argus.ui.components.color
import dev.houwert.argus.ui.components.icon
import dev.houwert.argus.ui.icons.Icon as Icons
import dev.houwert.argus.ui.theme.ArgusColors
import dev.houwert.argus.ui.theme.ArgusTheme

/** Opens an `argus://` link tapped in chat, in-app; unset, it opens like any other URL. */
val LocalOpenEntityLink = staticCompositionLocalOf<((EntityLink) -> Unit)?> { null }

/** Teammates by handle: their `@handle` in what a person typed draws as a pill to the teammate. */
val LocalMentionableTeammates = staticCompositionLocalOf<Map<String, TeammateMentions.Target>> { emptyMap() }

/** The glyph a pill leads with; the same one the screen it opens uses where it has one. */
val EntityLink.Kind.icon: ImageVector
  get() = when (this) {
    EntityLink.Kind.Agent -> Icons.agent
    EntityLink.Kind.Session -> Icons.branch
    EntityLink.Kind.Commit -> Icons.history
    EntityLink.Kind.Branch -> Icons.branch
    EntityLink.Kind.Automation -> Icons.automations
    EntityLink.Kind.Run -> Icons.runStart
    EntityLink.Kind.Teammate -> Icons.teammates
    EntityLink.Kind.Assistant -> Icons.assistant
    EntityLink.Kind.PullRequest -> Icons.pullRequest
    EntityLink.Kind.Issue -> Icons.issue
    EntityLink.Kind.Proposal -> Icons.proposal
    EntityLink.Kind.Blueprint -> Icons.blueprint
    EntityLink.Kind.Device -> Icons.devices
    EntityLink.Kind.Settings -> Icons.settings
    EntityLink.Kind.Usage -> Icons.usage
    EntityLink.Kind.Inbox -> Icons.inbox
    EntityLink.Kind.Screen -> Icons.link
    EntityLink.Kind.ExternalIssue -> Icons.issueOpen
    EntityLink.Kind.CiRun -> Icons.actions
  }

/** Pills' glyphs, for any `Text` showing inline markdown. A pull request or issue with a `?state=` gets GitHub's state glyph. */
val entityPillContent: Map<String, InlineTextContent> = EntityLink.Kind.entries.associate { kind ->
  pillId(kind) to InlineTextContent(Placeholder(1.em, 1.em, PlaceholderVerticalAlign.TextCenter)) {
    Icon(kind.icon, null, Modifier.fillMaxSize(), tint = ArgusTheme.colors.accent)
  }
} + EntityLink.PULL_REQUEST_STATES.associate { raw ->
  val state = SessionPullRequestState(raw)
  pullRequestPillId(raw) to InlineTextContent(Placeholder(1.em, 1.em, PlaceholderVerticalAlign.TextCenter)) {
    Icon(state.icon(), null, Modifier.fillMaxSize(), tint = state.color(ArgusTheme.colors))
  }
} + EntityLink.ISSUE_STATES.associate { raw ->
  issuePillId(raw) to InlineTextContent(Placeholder(1.em, 1.em, PlaceholderVerticalAlign.TextCenter)) {
    val closed = raw == "closed"
    val colors = ArgusTheme.colors
    Icon(if (closed) Icons.issueClosed else Icons.issueOpen, null, Modifier.fillMaxSize(), tint = if (closed) colors.prMerged else colors.prOpen)
  }
}

private fun pillId(kind: EntityLink.Kind) = "argus-pill:${kind.name}"

private fun pullRequestPillId(state: String) = "argus-pill:PullRequest:$state"

private fun issuePillId(state: String) = "argus-pill:ExternalIssue:$state"

/** The glyph a link's pill draws, by kind, and by state for a pull request or an issue. */
internal fun pillId(link: EntityLink): String =
  link.pullRequestState?.let(::pullRequestPillId) ?: link.issueState?.let(::issuePillId) ?: pillId(link.kind)

private const val PAD = "\u202F"
/** Marks a pill's run, so [PillText] can draw its capsule behind it. */
internal const val PILL_TAG = "argus-pill-run"
/** A pill's leading pad, glyph and pad; its trailing pad is one more. */
private const val LEAD = 3

internal object EntityPills {
  /**
   * [parsed] with each `argus://` link as a pill: a tinted run with its kind's glyph, opening
   * through [open]. Null when it has none, so plain text keeps the usual path.
   */
  fun annotate(
    parsed: InlineMarkdown.Parsed,
    theme: ArgusColors,
    open: (EntityLink, String) -> Unit,
    style: AnnotatedString.Builder.(InlineMarkdown.Span, Int, Int) -> Unit,
  ): AnnotatedString? {
    val pills = parsed.spans.mapNotNull { span ->
      (span.style as? InlineMarkdown.Style.Link)?.let { EntityLink.parse(it.url) }?.let { span to it }
    }
    if (pills.isEmpty()) return null
    val leads = pills.associate { (span, link) -> span.start to link }
    val trails = pills.map { it.first.end }.toSet()
    fun start(i: Int) = i + pills.sumOf { (s, _) -> (if (s.start < i) LEAD else 0) + (if (s.end <= i) 1 else 0) }
    fun end(i: Int) = i + pills.sumOf { (s, _) -> (if (s.start < i) LEAD else 0) + (if (s.end < i) 1 else 0) }
    val text = parsed.text
    val pillStyle = TextLinkStyles(SpanStyle(color = theme.text, fontWeight = FontWeight.Medium))
    return AnnotatedString.Builder().apply {
      for (i in 0..text.length) {
        if (i in trails) append(PAD)
        leads[i]?.let { link ->
          append(PAD)
          appendInlineContent(pillId(link), "\uFFFC")
          append(PAD)
        }
        if (i < text.length) append(text[i])
      }
      for (span in parsed.spans) {
        val pill = pills.firstOrNull { it.first === span }
        if (pill != null) {
          val (link, url) = pill.second to (span.style as InlineMarkdown.Style.Link).url
          addLink(LinkAnnotation.Clickable(url, pillStyle) { open(link, url) }, start(span.start), end(span.end) + 1)
          addStringAnnotation(PILL_TAG, url, start(span.start), end(span.end) + 1)
        } else {
          style(span, start(span.start), end(span.end))
        }
      }
    }.toAnnotatedString()
  }
}

/** Inline markdown whose pills get the Mac's capsule: a tinted, hairline-outlined box behind each line of the run. */
@Composable
internal fun PillText(text: AnnotatedString, modifier: Modifier = Modifier, color: Color, style: TextStyle) {
  val theme = ArgusTheme.colors
  val pills = remember(text) { text.getStringAnnotations(PILL_TAG, 0, text.length) }
  var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
  Text(
    text,
    if (pills.isEmpty()) modifier else modifier.drawBehind { layout?.let { drawPills(it, pills, theme.bgTertiary, theme.border) } },
    color = color, style = style, inlineContent = entityPillContent, onTextLayout = { layout = it },
  )
}

private fun DrawScope.drawPills(layout: TextLayoutResult, pills: List<AnnotatedString.Range<String>>, fill: Color, stroke: Color) {
  val radius = CornerRadius(5.dp.toPx())
  val inset = 1.dp.toPx()
  val hairline = 0.5.dp.toPx()
  for (pill in pills) {
    if (pill.end <= pill.start || pill.end > layout.layoutInput.text.length) continue
    val first = layout.getLineForOffset(pill.start)
    val last = layout.getLineForOffset(pill.end - 1)
    for (line in first..last) {
      val left = if (line == first) layout.getBoundingBox(pill.start).left else layout.getLineLeft(line)
      val right = if (line == last) layout.getBoundingBox(pill.end - 1).right else layout.getLineRight(line)
      if (right <= left) continue
      val topLeft = Offset(left, layout.getLineTop(line) + inset)
      val size = Size(right - left, layout.getLineBottom(line) - layout.getLineTop(line) - 2 * inset)
      drawRoundRect(fill, topLeft, size, radius)
      drawRoundRect(stroke, topLeft, size, radius, style = Stroke(hairline))
    }
  }
}
