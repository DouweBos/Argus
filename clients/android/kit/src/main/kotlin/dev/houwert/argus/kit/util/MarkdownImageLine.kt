package dev.houwert.argus.kit.util

/** `![alt](src)` standing alone in a paragraph, as READMEs put screenshots and badges. */
object MarkdownImageLine {
  data class Image(val alt: String, val source: String)

  /** `<…>` around a target lets it hold spaces; an optional `"title"` follows. */
  private val image = Regex("""!\[([^\]]*)]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+"[^"]*")?\s*\)""")

  /** The images when the paragraph is nothing but images; null otherwise. */
  fun images(paragraph: String): List<Image>? {
    val images = mutableListOf<Image>()
    var rest = 0
    for (match in image.findAll(paragraph)) {
      if (paragraph.substring(rest, match.range.first).isNotBlank()) return null
      val source = match.groupValues[2].ifEmpty { match.groupValues[3] }.trim()
      images += Image(match.groupValues[1], source)
      rest = match.range.last + 1
    }
    return if (images.isEmpty() || paragraph.substring(rest).isNotBlank()) null else images
  }
}

/**
 * Images an agent shows in its own message: a line that is nothing but `![alt](/absolute/path.png)`.
 * An image mid-sentence, or any web or relative target, keeps the whole line text, so a message
 * can't make the app contact a server. The twin of ArgusKit's `AgentImageLine` and client-core's.
 */
object AgentImageLine {
  data class Image(val alt: String, val path: String)

  /** A paragraph cut into its text and its image lines, in order. */
  sealed interface Segment {
    data class Text(val text: String) : Segment
    data class Images(val images: List<Image>) : Segment
  }

  private val windowsPath = Regex("""^[A-Za-z]:[\\/]""")

  /** `/…` on macOS and Linux, `C:\…` or `C:/…` on Windows. */
  fun isAbsoluteLocalPath(target: String): Boolean =
    (target.startsWith("/") && !target.startsWith("//")) || windowsPath.containsMatchIn(target)

  /** The images when [line] is only local-path images; null otherwise. */
  fun images(line: String): List<Image>? {
    val found = MarkdownImageLine.images(line) ?: return null
    if (!found.all { isAbsoluteLocalPath(it.source) }) return null
    return found.map { Image(it.alt, it.source) }
  }

  /** [paragraph] split line by line into text and image lines; null when no line is an image line. */
  fun segments(paragraph: String): List<Segment>? {
    val lines = paragraph.split("\n")
    if (lines.none { images(it) != null }) return null
    val out = mutableListOf<Segment>()
    val text = mutableListOf<String>()
    fun flush() {
      if (text.any { it.isNotBlank() }) out += Segment.Text(text.joinToString("\n"))
      text.clear()
    }
    for (line in lines) {
      val shown = images(line)
      if (shown == null) {
        text += line
      } else {
        flush()
        out += Segment.Images(shown)
      }
    }
    flush()
    return out
  }

  /** Every image a message's text blocks show, in order, outside fenced code: what its viewer pages across. */
  fun imagesIn(texts: List<String>): List<Image> = texts.flatMap { text ->
    MarkdownBlock.parse(text).flatMap { block ->
      if (block is MarkdownBlock.Paragraph) block.text.split("\n").flatMap { images(it).orEmpty() } else emptyList()
    }
  }
}
