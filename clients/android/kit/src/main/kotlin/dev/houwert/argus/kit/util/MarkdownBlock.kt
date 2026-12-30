package dev.houwert.argus.kit.util

/**
 * Block-level markdown structure. Inline formatting is left to the render site; this only
 * decides what is a heading, a list, a fence, a table or a paragraph.
 */
sealed interface MarkdownBlock {
  data class Heading(val level: Int, val text: String) : MarkdownBlock
  data class Paragraph(val text: String) : MarkdownBlock
  data class Code(val language: String?, val body: String) : MarkdownBlock
  data class Quote(val text: String) : MarkdownBlock
  /**
   * [start] is the first item's own number: agents refer back to it, so it's never renumbered from 1.
   * [levels] runs parallel to [items] and is empty when nothing is nested.
   */
  data class ListBlock(
    val items: List<String>,
    val ordered: Boolean,
    val start: Int = 1,
    val levels: List<ListLevel> = emptyList(),
  ) : MarkdownBlock {
    /** Each item's depth and the marker to draw: top-level items count from [start], nested ones use their own. */
    fun markers(): List<Pair<Int, String>> {
      var topIndex = 0
      return items.indices.map { index ->
        val level = levels.getOrNull(index) ?: ListLevel(0)
        if (level.depth > 0) {
          level.depth to (level.marker ?: if (level.depth == 1) "◦" else "▪")
        } else {
          (0 to if (ordered) "${start + topIndex}." else "•").also { topIndex += 1 }
        }
      }
    }
  }

  /** A list item's nesting. A nested numbered item keeps its own number as [marker]. */
  data class ListLevel(val depth: Int, val marker: String? = null)
  data class Table(val columns: List<String>, val rows: List<List<String>>) : MarkdownBlock
  data object Rule : MarkdownBlock

  companion object {
    private val itemStart = Regex("""^\s*([-*+]|\d+[.)])\s+""")
    private val trimmedItemStart = Regex("""^([-*+]|\d+[.)])\s+""")
    private val heading = Regex("""^(#{1,6})\s+(.*)$""")
    private val bullet = Regex("""^[-*+]\s+(.*)$""")
    private val numbered = Regex("""^(\d+)[.)]\s+(.*)$""")
    private val nestedItem = Regex("""^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$""")

    /** `|---|:--:|` and friends: the row that turns pipes into a table. */
    fun isTableSeparator(line: String): Boolean {
      val trimmed = line.trimSpaces()
      if (!trimmed.contains('-') || !(trimmed.startsWith("|") || trimmed.startsWith("-"))) return false
      return trimmed.all { it in "|-: \t" }
    }

    fun cells(line: String): List<String> {
      var trimmed = line.trimSpaces()
      if (trimmed.startsWith("|")) trimmed = trimmed.drop(1)
      if (trimmed.endsWith("|")) trimmed = trimmed.dropLast(1)
      return trimmed.split('|').map { it.trimSpaces() }
    }

    fun parse(source: String): List<MarkdownBlock> {
      val blocks = mutableListOf<MarkdownBlock>()
      val paragraph = mutableListOf<String>()
      val listItems = mutableListOf<String>()
      var listOrdered = false
      var listStart = 1
      val listLevels = mutableListOf<ListLevel>()
      // The indent column of the open item at each depth.
      val listIndents = mutableListOf<Int>()
      val quote = mutableListOf<String>()

      fun flushParagraph() {
        if (paragraph.isEmpty()) return
        blocks.add(Paragraph(paragraph.joinToString("\n")))
        paragraph.clear()
      }
      fun flushList() {
        if (listItems.isEmpty()) return
        val nested = listLevels.any { it.depth > 0 }
        blocks.add(ListBlock(listItems.toList(), listOrdered, listStart, if (nested) listLevels.toList() else emptyList()))
        listItems.clear()
        listLevels.clear()
        listIndents.clear()
        listStart = 1
      }
      fun flushQuote() {
        if (quote.isEmpty()) return
        blocks.add(Quote(quote.joinToString("\n")))
        quote.clear()
      }
      fun flushAll() {
        flushParagraph()
        flushList()
        flushQuote()
      }

      val lines = source.split("\n")
      var i = 0
      // A blank line inside a list: the list goes on if an item or an indented continuation follows.
      var blankInList = false
      while (i < lines.size) {
        val line = lines[i]
        i += 1

        if (listItems.isNotEmpty()) {
          val isBlank = line.trimSpaces().isEmpty()
          val indented = line.startsWith("  ") || line.startsWith("\t")
          if (isBlank) {
            blankInList = true
            continue
          }
          // Items hold text only, so a table under one ends the list and renders as its own block.
          val opensTable =
            line.trimSpaces().startsWith("|") && i < lines.size && isTableSeparator(lines[i])
          val column = line.takeWhile { it == ' ' || it == '\t' }.sumOf { if (it == '\t') 4 else 1 }
          // An item indented past the top level's is a sub-item.
          val base = listIndents.firstOrNull()
          val sub = if (base != null && column >= base + 2) nestedItem.find(line) else null
          if (sub != null) {
            if (column > listIndents.last()) {
              listIndents.add(column)
            } else {
              while (listIndents.size > 2 && listIndents.last() > column) listIndents.removeAt(listIndents.size - 1)
            }
            val number = sub.groupValues[1].takeIf { it.isNotEmpty() }?.let { "$it." }
            listItems.add(sub.groupValues[2])
            listLevels.add(ListLevel(listIndents.size - 1, number))
            blankInList = false
            continue
          }
          // An indented line under an item is that item's continuation.
          if (indented && !opensTable && !itemStart.containsMatchIn(line)) {
            val text = line.trimSpaces()
            listItems[listItems.size - 1] += (if (blankInList) "\n\n" else "\n") + text
            blankInList = false
            continue
          }
          val isItem = trimmedItemStart.containsMatchIn(line.trimSpaces())
          if ((blankInList || opensTable) && !isItem) flushList()
          blankInList = false
        }

        if (line.startsWith("```")) {
          flushAll()
          val language = line.drop(3).trimSpaces()
          val body = mutableListOf<String>()
          while (i < lines.size && !lines[i].startsWith("```")) {
            body.add(lines[i])
            i += 1
          }
          // Drop the closing fence, if the block was actually closed.
          if (i < lines.size) i += 1
          blocks.add(Code(language.ifEmpty { null }, body.joinToString("\n")))
          continue
        }

        val trimmed = line.trimSpaces()

        // A pipe row is only a table when the next line is its separator.
        if (trimmed.startsWith("|") && i < lines.size && isTableSeparator(lines[i])) {
          flushAll()
          val columns = cells(trimmed)
          i += 1
          val rows = mutableListOf<List<String>>()
          while (i < lines.size && lines[i].trimSpaces().startsWith("|")) {
            rows.add(cells(lines[i]))
            i += 1
          }
          blocks.add(Table(columns, rows))
          continue
        }

        if (trimmed.isEmpty()) {
          flushAll()
          continue
        }
        if (trimmed == "---" || trimmed == "***" || trimmed == "___") {
          flushAll()
          blocks.add(Rule)
          continue
        }
        heading.find(trimmed)?.let { match ->
          flushAll()
          blocks.add(Heading(match.groupValues[1].length, match.groupValues[2]))
          continue
        }
        if (trimmed.startsWith("> ")) {
          flushParagraph()
          flushList()
          quote.add(trimmed.drop(2))
          continue
        }
        bullet.find(trimmed)?.let { match ->
          flushParagraph()
          flushQuote()
          if (listItems.isNotEmpty() && listOrdered) flushList()
          listOrdered = false
          listItems.add(match.groupValues[1])
          listLevels.add(ListLevel(0))
          listIndents.clear()
          listIndents.add(line.takeWhile { it == ' ' }.length)
          continue
        }
        numbered.find(trimmed)?.let { match ->
          flushParagraph()
          flushQuote()
          if (listItems.isNotEmpty() && !listOrdered) flushList()
          if (listItems.isEmpty()) listStart = match.groupValues[1].toIntOrNull() ?: 1
          listOrdered = true
          listItems.add(match.groupValues[2])
          listLevels.add(ListLevel(0))
          listIndents.clear()
          listIndents.add(line.takeWhile { it == ' ' }.length)
          continue
        }

        flushList()
        flushQuote()
        paragraph.add(line)
      }
      flushAll()
      return blocks
    }
  }
}
