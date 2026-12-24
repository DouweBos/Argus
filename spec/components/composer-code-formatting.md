# Composer code formatting

While you type in the chat composer, markdown code written with backticks shows in the code font, so a command, path or snippet reads as code before it is sent.

**Level:** component<br>
**Leads:** both<br>
**Used by:** the chat composer on every platform

## Anatomy

Status: observed

- A code span: an `inline` run of text between matching backticks, or a ``` fenced block from its opening line to its closing fence.
- Drawn in the platform's monospaced font at the composer's text size.
- An inline span sits on the code tint the transcript uses for code (`bgTertiary`).
- A fenced block sits in one rounded box the full width of the field, in the transcript code block's tint and small radius, with its text inset from the box's edge. Its lines carry no tint of their own.
- The backticks, and a fence's language hint, stay visible but dimmed (`textMuted`).
- A fence whose language hint names a grammar the transcript can highlight gets the transcript's syntax colours. Any other fence is plain code. So typing keeps up, a fence over 32K characters stays plain code too.
- The draft's text never changes: what you send is exactly what you typed.

## States

Status: observed

| State                         | What shows                                                             |
| ----------------------------- | ---------------------------------------------------------------------- |
| Closed inline span            | Monospaced on the tint, backticks dimmed                               |
| Unclosed inline span          | Plain text, until the matching backticks are typed                     |
| Closed fence                  | One box from the opening to the closing fence line, fence lines dimmed |
| Fence with a known language   | As a closed fence, its body in syntax colours                          |
| Unclosed fence (still typing) | Boxed and styled from the opening fence to the end of the draft        |

## Rules

Status: observed

- [Mac] [iPhone] [Android] [Windows/Linux] Given a run of backticks, when a run of the same length follows on the same line, then everything from the first run to the end of the second is a code span, and runs of other lengths inside it are code. test `ComposerCodeSpansTests.swift#aSpanClosesOnlyOnARunOfTheSameLength`, test `ComposerCodeSpansTest.kt#aSpanClosesOnlyOnARunOfTheSameLength`
- [Mac] [iPhone] [Android] [Windows/Linux] Given backticks, when no matching run follows on their line, then they stay plain text, so an inline span never crosses a line break. test `ComposerCodeSpansTests.swift#anUnclosedSpanIsPlainText`, test `ComposerCodeSpansTest.kt#anUnclosedSpanIsPlainText`
- [Mac] [iPhone] [Android] [Windows/Linux] Given a line of three or more backticks (up to three spaces in, an info string without backticks after), when later lines follow, then it opens a fence that runs to a line of at least as many backticks, or to the end of the draft. test `ComposerCodeSpansTests.swift#aFenceRunsToItsClosingLine`, test `ComposerCodeSpansTests.swift#anUnclosedFenceRunsToTheEnd`, test `ComposerCodeSpansTest.kt#aFenceRunsToItsClosingLine`, test `ComposerCodeSpansTests.swift#aFenceClosesOnACRLFLine`, test `ComposerCodeSpansTest.kt#aFenceClosesOnACRLFLine`
- [Mac] [iPhone] [Android] [Windows/Linux] Given three backticks, when they open and close on the same line, then the span is inline code, not a fence. test `ComposerCodeSpansTests.swift#backticksOnOneLineAreInlineNotAFence`, test `ComposerCodeSpansTest.kt#backticksOnOneLineAreInlineNotAFence`
- [Mac] Given a draft with code, when it is styled, then its text, caret and undo history are unchanged. test `ComposerFieldTests.swift#codeSpansDrawMonospacedWithoutTouchingTheText`
- [iPhone] Given a draft with code, when it is styled, then its text, caret and undo history are unchanged. test `PastingTextViewTests.swift#codeSpansDrawMonospacedWithoutTouchingTheTextOrItsHistory`
- [Android] [Windows/Linux] Given a draft with code, when it is styled, then its text, caret and undo history are unchanged. no coverage: Compose's output transformation only adds styles and cannot edit the text
- [Mac] [iPhone] [Android] [Windows/Linux] Given a fence, when its opening line names a language, then the language is the first word after the backticks. test `ComposerCodeSpansTests.swift#aFenceNamesItsLanguage`, test `ComposerCodeSpansTest.kt#aFenceNamesItsLanguage`
- [Mac] [iPhone] [Android] [Windows/Linux] Given a code span, when it is styled, then its backticks and a fence's whole opening and closing lines are the dimmed markers, and the rest is its body. test `ComposerCodeSpansTests.swift#markersAreTheBackticksAndFenceLines`, test `ComposerCodeSpansTest.kt#markersAreTheBackticksAndFenceLines`
- [Mac] Given a fence with a known language, when it is styled, then its body takes syntax colours, its fence lines the muted colour, and no glyph in it carries a tint. test `ComposerFieldTests.swift#aFencedBlockIsBoxedDimmedAndHighlighted`
- [Mac] [iPhone] Given an input method is composing, when its marked text is in the field, then styling waits until it commits. no coverage: needs a live input method
- [Android] [Windows/Linux] Given a command's argument hint, when it shows after a draft with code, then it is laid out after the styled text, so it still lands at the caret. no coverage: needs a rendered field

## Interactions

Status: observed

- [Mac] [iPhone] Given an open span, when you type its closing backticks, then it turns monospaced at once, and deleting them turns it back to plain text. story `composer/code-formatting`
- [Mac] [iPhone] Given a fenced block, when the field shows it, then one rounded box surrounds it from its opening to its closing fence line. story `composer/code-formatting`
- [Android] [Windows/Linux] Given an open span, when you type its closing backticks, then it turns monospaced at once, and deleting them turns it back to plain text. no coverage: no Compose gallery story for the composer yet

## Platform notes

Status: observed

- **Web:** not built yet. The web composer is a plain `<textarea>`, which can't style part of its text; it needs an overlay layer drawn behind it.

## Conformance

Status: observed

| Platform      | Status  | Notes                         |
| ------------- | ------- | ----------------------------- |
| Mac           | Leads   |                               |
| iPhone        | Leads   |                               |
| iPad          | Matches | Shares the iPhone's field     |
| Windows/Linux | Matches |                               |
| Android       | Matches |                               |
| Web           | Drift   | Not built; see Platform notes |

## Open questions

- Should the web composer get it through an overlay behind the textarea? Owner: Matt Dickey.

## Implementations

- Mac: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/ComposerField.swift` (`ComposerTextView.styleCode`), spans from `ComposerCodeSpans.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/PastingTextView.swift` (`ImagePastingTextView.styleCode`)
- Windows/Linux: `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/composer/DesktopComposerField.kt`, spans from `ComposerCodeSpans.kt` in `:ui` commonMain
- Android: `clients/android/ui/src/androidMain/kotlin/dev/houwert/argus/ui/composer/ComposerField.kt`
- Web: none
