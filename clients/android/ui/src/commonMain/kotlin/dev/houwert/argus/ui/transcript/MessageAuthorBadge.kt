package dev.houwert.argus.ui.transcript

import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.Role
import dev.houwert.argus.ui.components.Badge
import java.net.URI

/** Where a message's source link points, for telemetry; never the link itself. */
enum class MessageSourceKind(val wire: String) {
  Slack("slack"),
  Linear("linear"),
  Other("other");

  companion object {
    fun of(url: URI): MessageSourceKind {
      val host = url.host?.lowercase().orEmpty()
      fun under(domain: String) = host == domain || host.endsWith(".$domain")
      return when {
        under("slack.com") -> Slack
        under("linear.app") -> Linear
        else -> Other
      }
    }
  }
}

/** Told when a message's source link opens; the app records it its own way. */
val LocalMessageSourceOpened = staticCompositionLocalOf<((MessageSourceKind) -> Unit)?> { null }

/** Only a web page opens; anything else leaves the badge plain. */
internal fun messageSourceLink(raw: String?): URI? {
  if (raw.isNullOrEmpty()) return null
  val uri = runCatching { URI(raw) }.getOrNull() ?: return null
  val scheme = uri.scheme?.lowercase()
  return if ((scheme == "https" || scheme == "http") && !uri.host.isNullOrEmpty()) uri else null
}

/** Who sent a message, linking to the Slack message or Linear comment it came from when there is one. */
@Composable
fun MessageAuthorBadge(author: String, url: String?) {
  val link = messageSourceLink(url)
  if (link == null) {
    Badge(author)
    return
  }
  val uriHandler = LocalUriHandler.current
  val opened = LocalMessageSourceOpened.current
  Badge(
    author,
    Modifier.clip(CircleShape).clickable(role = Role.Button, onClickLabel = "Open source") {
      opened?.invoke(MessageSourceKind.of(link))
      runCatching { uriHandler.openUri(link.toString()) }
    },
  )
}
