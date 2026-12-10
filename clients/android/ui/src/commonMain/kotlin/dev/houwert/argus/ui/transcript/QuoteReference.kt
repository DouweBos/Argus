package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.houwert.argus.kit.protocol.generated.RemoteMessageQuoteRole
import dev.houwert.argus.ui.theme.ArgusTheme
import dev.houwert.argus.ui.theme.argusFont

/** Who said the quoted words. */
fun quoteAuthor(role: RemoteMessageQuoteRole?): String? = when (role) {
  RemoteMessageQuoteRole.user -> "You"
  RemoteMessageQuoteRole.assistant -> "Agent"
  else -> null
}

/** The quoted words on one or two lines; collapsed whitespace so a long reply's first line leads. */
fun quoteExcerpt(text: String): String = text.trim().replace(Regex("\\s+"), " ")

/** A quote bar beside the words it quotes: above a reply's bubble, and in the composer's chip. */
@Composable
fun QuoteBlock(text: String, author: String?, modifier: Modifier = Modifier) {
  val theme = ArgusTheme.colors
  val excerpt = quoteExcerpt(text)
  Row(
    modifier.height(IntrinsicSize.Min).semantics(mergeDescendants = true) {
      contentDescription = listOfNotNull(author?.let { "Replying to $it" } ?: "Replying to", excerpt).joinToString(": ")
    },
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    Box(Modifier.width(3.dp).fillMaxHeight().background(theme.accent, RoundedCornerShape(2.dp)))
    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
      author?.let { Text(it, color = theme.textSecondary, style = argusFont(12, FontWeight.Medium), maxLines = 1) }
      Text(excerpt, color = theme.textMuted, style = argusFont(13), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
  }
}
