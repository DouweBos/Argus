# Markdown blocks

How an agent's markdown is split into blocks (headings, paragraphs, lists, tables, quotes, code fences and rules) before each block is drawn. Inline formatting inside a block is left to the platform's inline renderer.

**Level:** component<br>
**Leads:** both<br>
**Used by:** the transcript, Linear issue bodies and every other markdown view in the native apps

## Anatomy

Status: observed

- A list is one block of items. Each item is text with a depth: 0 for a top-level item, 1 and deeper for sub-items.
- Top-level markers are `•` or the item's number. Sub-bullets are `◦` at depth 1 and `▪` deeper. A numbered sub-item shows its own number.
- Each depth indents its item by 16 pt.
- A table is its own block: a header row and body rows, with columns sized to their content.
- In an agent's message, a line of nothing but local-path images (`![alt](/absolute/path.png)`) is its own block, drawn as images; see [Transcript image](transcript-image.md).

## States

Status: observed

| State            | What shows                                               |
| ---------------- | -------------------------------------------------------- |
| Flat list        | One marker per item, all at the same indent              |
| Nested list      | Sub-items indented 16 pt per depth with `◦` / `▪`        |
| Table under item | The list, then the table as its own block, then the rest |

## Rules

Status: observed

- [Mac] [iPhone] [Android] [Windows/Linux] Given a pipe row, when the next line is a `|---|` separator, then it is a table; otherwise it stays prose. test `MarkdownBlockTests.swift#table`, test `MarkdownBlockTests.swift#pipesAreNotAlwaysTables`, test `MarkdownBlockTest.kt#aPipeRowFollowedByASeparatorIsATable`, test `MarkdownBlockTest.kt#pipesWithoutASeparatorStayProse`
- [Mac] [iPhone] [Android] [Windows/Linux] Given an ordered list, when it starts past 1 or resumes after a heading, then it keeps the agent's numbers. test `MarkdownBlockTests.swift#orderedListStart`, test `MarkdownBlockTest.kt#orderedListKeepsTheAgentsNumberingAcrossHeadings`
- [Mac] [iPhone] [Android] [Windows/Linux] Given an indented line under an item, when it is not an item itself, then it continues that item's text. test `MarkdownBlockTests.swift#looseOrderedList`, test `MarkdownBlockTest.kt#aLooseOrderedListWithIndentedContinuationsStaysOneList`
- [Mac] [iPhone] [Android] [Windows/Linux] Given an item indented at least two columns past the top-level items, when it follows an item, then it nests one level under the item above it. Top-level numbering skips sub-items, and a numbered sub-item keeps its own number. test `MarkdownBlockTests.swift#nestedList`, test `MarkdownBlockTest.kt#indentedItemsNestUnderTheirParentAndKeepTheirOwnNumbers`
- [Mac] [iPhone] [Android] [Windows/Linux] Given a table indented under a list item, when it is parsed, then the list ends and the table renders as a table, never as the item's text. test `MarkdownBlockTests.swift#tableUnderListItem`, test `MarkdownBlockTest.kt#aTableIndentedUnderAListItemRendersAsATableAfterTheList`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an agent's message, when a line in a paragraph is nothing but local-path images, then the paragraph splits around it and the line becomes an image block; inside a code fence it stays code. test `AgentImageLineTests.swift#fences`, test `AgentImageLineTest.kt#paragraphSplitsIntoTextAndImageLines`, test `AgentImageLineTest.kt#messageImagesSkipFencedCode`, test `agentImageLine.test.ts#makes each image line its own paragraph and leaves fences alone`

## Interactions

Status: observed

- Markdown blocks are display only; links and selection inside them follow the view they sit in.

## Platform notes

Status: observed

- **Web:** Peacock's `Markdown` uses a CommonMark + GFM renderer, which nests lists and tables on its own. It shares none of this parser, except agent image lines: `client-core` makes each its own paragraph before rendering.
- **Native list items hold text only:** a table or fence under an item renders after the list rather than inside the item.

## Conformance

Status: observed

| Platform      | Status  | Notes                                    |
| ------------- | ------- | ---------------------------------------- |
| Mac           | Leads   |                                          |
| iPhone        | Leads   |                                          |
| iPad          | Matches | Shares the iPhone's views                |
| Windows/Linux | Matches |                                          |
| Android       | Matches |                                          |
| Web           | Matches | Its own GFM renderer; see Platform notes |

## Open questions

- Should a table or code fence under a list item render inside the item, indented, as on the web?

## Implementations

- Parser: `clients/apple/ArgusKit/Sources/ArgusKit/Util/MarkdownBlock.swift`, `clients/android/kit/src/main/kotlin/dev/houwert/argus/kit/util/MarkdownBlock.kt`; agent image lines: `clients/apple/ArgusKit/Sources/ArgusKit/Util/MarkdownImageLine.swift`, `clients/android/kit/src/main/kotlin/dev/houwert/argus/kit/util/MarkdownImageLine.kt`, `packages/client-core/src/agentImageLine.ts`
- Mac transcript: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptMarkdown.swift`
- iPhone/iPad and other Apple views: `clients/apple/ArgusUI/Sources/ArgusUI/Views/MarkdownView.swift`
- Android, Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/MarkdownView.kt`, `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/integrations/LinearMarkdown.kt`
- Web: `packages/peacock/src/components/Markdown/Markdown.tsx`
