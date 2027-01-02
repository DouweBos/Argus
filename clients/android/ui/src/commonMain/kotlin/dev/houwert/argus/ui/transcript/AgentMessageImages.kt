package dev.houwert.argus.ui.transcript

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import dev.houwert.argus.core.images.ChatImageRef
import dev.houwert.argus.kit.util.AgentImageLine
import dev.houwert.argus.ui.components.FlowRow

/**
 * The local images of the agent message being drawn, in order: set only around an agent's message,
 * so [MarkdownView] draws its image lines there and nowhere else, and the viewer pages across all of them.
 */
val LocalAgentMessageImages = staticCompositionLocalOf<List<ChatImageRef>?> { null }

/** Every image an agent's message shows by path, outside fenced code. */
fun agentMessageImages(textBlocks: List<String>): List<ChatImageRef> =
  AgentImageLine.imagesIn(textBlocks).map { ChatImageRef.local(it.path) }.distinct()

/** An image line of an agent's message: its images in a row at the message's width, wrapping when several. */
@Composable
internal fun AgentImageRow(images: List<AgentImageLine.Image>, siblings: List<ChatImageRef>, modifier: Modifier = Modifier) {
  if (images.size == 1) {
    AgentImage(images[0], siblings, modifier)
  } else {
    FlowRow(modifier, spacing = 6.dp, rowSpacing = 6.dp, packed = true) { images.forEach { AgentImage(it, siblings) } }
  }
}

@Composable
private fun AgentImage(image: AgentImageLine.Image, siblings: List<ChatImageRef>, modifier: Modifier = Modifier) {
  val ref = ChatImageRef.local(image.path)
  TranscriptImage(ref, modifier, siblings = siblings.takeIf { ref in it } ?: listOf(ref), label = image.alt)
}
