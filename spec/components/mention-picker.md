# Mention picker

The menu the composer opens when you type `@`. Today it lists the session's files and folders. It inserts an `@path` mention that the agent reads as a file reference, and your sent message links the mention back to the file.

**Level:** component<br>
**Leads:** both<br>
**Uses:** none<br>
**Used by:** [Teammate mentions](../composites/teammate-mentions.md)

## Anatomy

Status: confirmed by @8bit-echo in conversation, 2026-12-18

A floating list above the composer:

1. **Header.** "Files" while searching, or the folder being browsed (`src/components/`), truncated at the head.
2. **Rows,** one per item. Each row has a file-type icon (a folder icon for folders), the name, and the parent folder as a muted hint in search mode. Folders end in a chevron.
3. While browsing, the first row is **Link `<folder>`**, with a link icon in the accent color. It mentions the folder itself.

## States

Status: confirmed by @8bit-echo in conversation, 2026-12-18

| State                                                | What shows                                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No `@` before the caret                              | Nothing                                                                                                                                                 |
| `@` that doesn't start a word (`a@b`)                | Nothing                                                                                                                                                 |
| `@` and a space typed after it                       | Nothing: the mention ended                                                                                                                              |
| Search: `@` or `@but`                                | "Files", then up to six matching folders and then files, at most twelve rows. Ranked by name: exact match, then prefix, then contains. Case-insensitive |
| Search with no match                                 | Nothing                                                                                                                                                 |
| Browse: the query has `/`, or starts with `~` or `.` | The folder's path as the header, **Link `<folder>`**, then its entries filtered by the text after the last `/`                                          |
| Browse while the folder is loading                   | Nothing until the host answers                                                                                                                          |
| Dismissed with Esc                                   | Nothing until the text changes                                                                                                                          |
| Simple composer (an embedder's)                      | Never opens                                                                                                                                             |

## Rules

Status: confirmed by @8bit-echo in conversation, 2026-12-18

- [Mac] [iPhone] [iPad] Given text with an `@` that starts a word, when the caret is anywhere in that word, then the picker opens with the text from `@` to the caret as the query. test `MentionPickerTests.swift#a mention starts at an @ that begins a word and runs to the caret`
- [Android] [Windows/Linux] Given text with an `@` that starts a word, when the caret is anywhere in that word, then the picker opens with the text from `@` to the caret as the query. test `MentionPickerTest.kt#a mention starts at an @ that begins a word and runs to the caret`
- [Web] Given text with an `@` that starts a word, when the caret is anywhere in that word, then the picker opens with the text from `@` to the caret as the query. no coverage: the web's mention detection has no test
- [Mac] [iPhone] [iPad] Given a search query, when the picker lists, then up to six matching folders come before the files, ranked by name, with at most twelve rows. test `MentionPickerTests.swift#search caps directories at six and the total at twelve`
- [Android] [Windows/Linux] Given a search query, when the picker lists, then up to six matching folders come before the files, ranked by name, with at most twelve rows. test `MentionPickerTest.kt#search caps directories at six and the total at twelve`
- [Mac] [iPhone] [iPad] Given a query with `/` or starting with `~` or `.`, when the picker lists, then it browses that folder from the host and leads with Link. test `MentionPickerTests.swift#browsing leads with linking the directory, then filters its entries`
- [Android] [Windows/Linux] Given a query with `/` or starting with `~` or `.`, when the picker lists, then it browses that folder from the host and leads with Link. test `MentionPickerTest.kt#browsing leads with linking the directory, then filters its entries`
- [Mac] [iPhone] [iPad] Given a simple composer, when `@` is typed, then no picker opens. test `ComposerModelTests.swift#a simple composer opens neither the / nor the @ menu`
- [Mac] [iPhone] [iPad] Given a sent message of your own with `@path`, when it shows in the transcript, then the mention links to the file, with or without an extension. test `LinkifyTests.swift#typed text links @mentions, not bare paths`
- [Mac] [iPhone] [iPad] Given files dropped on the composer, when they land, then each becomes an `@path` mention with its spaces escaped. test `MentionPickerTests.swift#dropped files become escaped mentions`
- The placeholder says "Ask anything, @ for files, / for commands" on every platform.

## Interactions

Status: confirmed by @8bit-echo in conversation, 2026-12-18

- [Mac] [iPhone] [iPad] Given a file row, when it is picked, then the token becomes `@path ` and the picker closes. test `MentionPickerTests.swift#a file inserts @path and a space; a directory drills in`
- [Mac] [iPhone] [iPad] Given a folder row, when it is picked, then the token becomes `@path/` and the picker stays open, browsing that folder. test `MentionPickerTests.swift#a file inserts @path and a space; a directory drills in`
- [Android] [Windows/Linux] Given a file or folder row, when it is picked, then a file inserts `@path ` and closes, and a folder drills in. test `MentionPickerTest.kt#a file inserts @path and a space and a directory drills in`
- [Mac] [Windows/Linux] [Web] Given the picker is open, when ↑ or ↓ is pressed, then the selection moves; Tab or Return picks the selected row. no coverage: keyboard steps aren't tested yet
- [Mac] Given the picker is open, when Esc is pressed, then it closes until the text changes. test `ComposerModelTests.swift#Esc closes the menu until the text changes`
- [Mac] [iPhone] [iPad] Given a slash command menu and a mention could both open, when the composer decides, then the slash menu wins. no coverage: the precedence isn't tested on its own

## Platform notes

Status: confirmed by @8bit-echo in conversation, 2026-12-18

- **iPhone, iPad without a keyboard, Android:** rows are tapped. There is no selection highlight, because there are no arrow keys to move it.

## Conformance

Status: confirmed by @8bit-echo in conversation, 2026-12-18

| Platform      | Status     | Notes                                                    |
| ------------- | ---------- | -------------------------------------------------------- |
| Mac           | Leads      |                                                          |
| iPhone        | Leads      |                                                          |
| iPad          | Matches    |                                                          |
| Windows/Linux | Matches    |                                                          |
| Android       | Matches    |                                                          |
| Web           | Unverified | Ported from the desktop picker; no tests or gallery yet. |

## Open questions

- Should the picker get a gallery story on the Mac, iPhone and Android? Today only Peacock's `FileMentionPicker` story shows it. Owner: @8bit-echo

## Implementations

- Mac: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/MentionPicker.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/MacChatInputLists.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/PhoneMentionList.swift`
- Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/MentionPicker.kt`, `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/composer/ComposerPlatform.desktop.kt`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/PhoneMentionList.kt`
- Web: `clients/argus-web/src/ui/useMentionPicker.ts`, `packages/peacock/src/components/FileMentionPicker/FileMentionPicker.tsx`
