package dev.houwert.argus.ui.transcript

import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontWeight
import dev.houwert.argus.core.routing.EntityLink
import dev.houwert.argus.ui.theme.ArgusColors
import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull

class EntityPillsTest {
  private fun annotate(source: String, opened: MutableList<EntityLink> = mutableListOf()) =
    EntityPills.annotate(InlineMarkdown.parse(source), ArgusColors.Dark, { link, _ -> opened += link }) { span, start, end ->
      if (span.style == InlineMarkdown.Style.Bold) addStyle(SpanStyle(fontWeight = FontWeight.Bold), start, end)
    }

  @Test
  fun plainLinksStayOnTheUsualPath() {
    assertNull(annotate("See [docs](https://argus.houwert.dev) and **this**."))
  }

  @Test
  fun aPillWrapsItsLabelInPadsAndAGlyph() {
    val text = annotate("Started [Nightly](argus://automations/a1/runs/r1) **now**.")!!
    assertEquals("Started \u202F\uFFFC\u202FNightly\u202F now.", text.text)
    val link = text.getLinkAnnotations(0, text.length).single()
    assertEquals("argus://automations/a1/runs/r1", (link.item as LinkAnnotation.Clickable).tag)
    assertEquals(8 to 19, link.start to link.end)
    // The capsule is drawn over the same run the tap covers.
    val run = text.getStringAnnotations(PILL_TAG, 0, text.length).single()
    assertEquals(8 to 19, run.start to run.end)
    // Spans after the pill move past what it added.
    val bold = text.spanStyles.single { it.item.fontWeight == FontWeight.Bold }
    assertEquals(20 to 23, bold.start to bold.end)
  }

  @Test
  fun tappingOpensTheEntity() {
    val opened = mutableListOf<EntityLink>()
    val text = annotate("[Ada](argus://teammates/t1)", opened)!!
    val link = text.getLinkAnnotations(0, text.length).single().item as LinkAnnotation.Clickable
    link.linkInteractionListener?.onClick(link)
    assertEquals(EntityLink.Kind.Teammate, opened.single().kind)
  }

  @Test
  fun pullRequestPillsDrawTheirStateGlyph() {
    val merged = EntityLink.parse("argus://pull-requests/acme/web/12?state=merged")!!
    assertEquals("argus-pill:PullRequest:merged", pillId(merged))
    assertEquals(true, pillId(merged) in entityPillContent)
    // No state: today's pull request glyph.
    assertEquals("argus-pill:PullRequest", pillId(EntityLink.parse("argus://pull-requests/acme/web/12")!!))
    val text = annotate("See [#12](argus://pull-requests/acme/web/12?state=draft)")!!
    assertEquals("argus-pill:PullRequest:draft", text.getStringAnnotations(0, text.length).single { it.tag.startsWith("androidx.compose.foundation.text.inlineContent") }.item)
  }
}
