# Transcript image

An image in a chat: one attached to a message, one a tool call returned (a screenshot, an image the agent read), or one an agent shows in its own message with markdown. The chat carries only a reference to it; the app fetches the image when it scrolls into view.

**Level:** component<br>
**Leads:** both<br>
**Used by:** [Tool call card](tool-call-card.md), [Simple transcript](simple-transcript.md), agent messages

## Anatomy

Status: observed

1. **Frame** — a rounded rectangle at the image's own aspect ratio, capped at the height its place allows (a message attachment, a tool result, a queued message's thumbnail). Its size is known before the image arrives, so the chat doesn't jump when it loads.
2. **Content** — the image, a small spinner while it loads, or the failed state's icon, line and Retry button.
3. **In an agent message** (confirmed by @DouweBos on 2027-01-02): a line that is only markdown images, `![alt](/absolute/path.png)`, one or more, draws those images in a row at the message's width, in place of the line. The alt text is the image's accessibility label.

## States

Status: observed

| State                  | What shows                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading                | The frame in the hover fill at the image's size (80 pt tall when the computer doesn't say its size), a small spinner in the middle                                              |
| Loaded                 | The image, scaled to fit the frame; it opens the image viewer                                                                                                                   |
| Failed                 | The same frame and fill, a warning icon, "Couldn't load image" in secondary text and a Retry button; the frame keeps its size                                                   |
| Failed, narrow frame   | Too thin for the line and button (a portrait screenshot, a thumbnail): the warning icon over a retry icon button, no text                                                       |
| Attached, not yet sent | The image from the device itself, never fetched                                                                                                                                 |
| Not shown              | An agent message's image the computer won't serve (missing, outside the allowed folders, not an image, too large): the failed state without Retry, saying "Image not available" |

## Rules

Status: observed

- [Mac] [iPhone] Given an image the computer sent with its size, when the chat shows it before the bytes arrive, then the placeholder has the image's aspect ratio at the height its place allows. story `transcript/image-loading`
- [Mac] [iPhone] Given an image whose fetch failed, when the chat shows it, then it shows the failed state at the same size, never an endless spinner. story `transcript/image-failed`
- [Mac] [iPhone] Given an image that is scrolled out of view, when the chat opens, then it is not fetched until it scrolls into view. no coverage: fetch timing isn't driven in a story
- [Mac] [iPhone] Given the same screenshot in two chats, when the second one shows it, then it comes from the app's cache instead of the computer. test `ChatImageCacheTests.swift#sameShaIsFetchedOnce`
- [Mac] [iPhone] Given many images viewed, when the cache passes its limit, then the least recently used are dropped from memory and stay on disk until the disk limit. test `ChatImageCacheTests.swift#evictsLeastRecentlyUsed`
- [Mac] [iPhone] Given a computer from before image references, when the chat shows an image, then it is fetched the old way and shows the same states. test `ChatImageCacheTests.swift#fallsBackToImageId`
- [Android] [Windows/Linux] Given the same screenshot in two chats, when the second one shows it, then it comes from the app's cache instead of the computer. test `ChatImageCacheTest.kt`
- [Web] Given the same screenshot in two chats, when the second one shows it, then it comes from the page's cache instead of the computer. test `chatImages.test.ts`

### Images in agent messages

Status: confirmed by @DouweBos on 2027-01-02

- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an agent message with a line that is only one or more `![alt](path)` images, when the chat shows it, then the images draw in place of the line, with the loading, loaded and failed states above. story `transcript/agent-image-loaded`, story `transcript/agent-image-loading`, story `transcript/agent-image-unavailable`, test `AgentImageLineTests.swift#imageOnlyLine`, test `AgentImageLineTest.kt#imageOnlyLine`, test `AgentImageLineTest.kt#paragraphSplitsIntoTextAndImageLines`, test `agentMessageImages.test.tsx#draws a line of nothing but images`, test `agentMessageImages.test.tsx#shows a failed fetch with Retry`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an image in the middle of a sentence, when the chat shows it, then it stays text: only a line of nothing but images is drawn. test `AgentImageLineTests.swift#midSentence`, test `AgentImageLineTest.kt#imageMidSentenceStaysText`, test `agentMessageImages.test.tsx#keeps an image in the middle of a sentence as text`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an image path, when it is an absolute path to a PNG, JPEG, GIF or WebP file under the agent's session worktree(s), its project's root or the agent's scratchpad, then the computer serves it; any other path, type, or a file over 20 MB is not served and shows "Image not available". test `capabilities.localImages.test.ts#refuses a file outside every root`, test `capabilities.localImages.test.ts#symlink escapes`, test `capabilities.localImages.test.ts#refuses a non-image named like one`, test `capabilities.localImages.test.ts#refuses a file over 20 MB`, test `capabilities.localImages.test.ts#refuses a missing file`, test `AgentImageCacheTests.swift#refusalIsUnavailable`, test `AgentImageCacheTest.kt#refusalIsUnavailableWithoutRetry`, test `agentMessageImages.test.tsx#shows loading and not available`, story `transcript/agent-image-unavailable`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an `http(s)` image URL, when the chat shows it, then it stays a link and is never loaded, so an agent's message can't make the app contact a server. test `AgentImageLineTests.swift#httpURL`, test `AgentImageLineTest.kt#webUrlStaysText`, test `agentMessageImages.test.tsx#keeps a web image a link and never loads it`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given a file that changes after the message, when the chat shows it again, then it shows the file as it is now. test `capabilities.localImages.test.ts#answers unchanged for the version the app has`, test `AgentImageCacheTests.swift#changedFileShowsNewBytes`, test `AgentImageCacheTest.kt#changedFileShowsAsItIsNow`, test `chatImages.test.ts#shows a changed one as it is now`
- Agents are told in Argus's instructions that they can show an image this way, on its own line, with an absolute path.
- An agent message's image file is kept in memory only, with the file's modification time and size; each time it is shown again the app asks the computer whether it changed, and keeps showing it meanwhile.

## Interactions

Status: observed

- [Mac] [iPhone] Given a loaded image, when the user clicks it, then the image viewer opens at it, paging across the other images in its message or tool result. story `transcript/image-viewer-file`
- [Mac] [iPhone] Given a failed image, when the user clicks Retry, then it shows Loading and fetches again. no coverage: tapping isn't driven in a story
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given a loaded image in an agent message, when the user clicks it, then the image viewer opens at it, paging across the other images in that message. test `AgentMessageImagesTests.swift#opensViewerAcrossMessage`, test `TranscriptLogicTest.kt#agentMessageImagesOpenTheViewerPagingAcrossTheMessage`, test `agentMessageImages.test.tsx#opens the viewer at the clicked image` (confirmed by @DouweBos on 2027-01-02)

## Platform notes

Status: observed

- **Phones:** the disk cache is the app's caches folder, which the system may clear when space runs low; the image is fetched again when next shown.
- **Web:** the disk cache is the browser's Cache Storage for the page's origin.
- **Agent message images:** the computer's size isn't known before they load, so their placeholder is 240 × 80 pt (the spec fixes only the height). A loaded one has a 1 px border so a white screenshot keeps its edge. An image that isn't drawn shows as its alt text, and a web one as a link with its alt text.
- **Mac, Android, Windows/Linux:** while an agent's reply is still streaming, its image lines show as text; they become images once the message is complete.
- **Android, Windows/Linux:** there is no narrow failed variant; a thin failed frame shows the line and button as in a wide one.
- **Windows/Linux:** the image viewer pages with previous/next buttons and the arrow keys; it has no zoom, Save or Share.
- **Web:** the image viewer pages across a message's images with previous/next buttons and the arrow keys.
- **Web:** a message's 32 px attachment thumbnails are too small even for the narrow failed state, so a failed one shows only the warning icon, which is itself the Retry button.

## Conformance

Status: observed

| Platform      | Status  | Notes                                      |
| ------------- | ------- | ------------------------------------------ |
| Mac           | Leads   |                                            |
| iPhone        | Leads   |                                            |
| iPad          | Matches | The iPhone app's view                      |
| Windows/Linux | Matches | No narrow failed frame; see Platform notes |
| Android       | Matches | No narrow failed frame; see Platform notes |
| Web           | Matches |                                            |

## Open questions

- Should an agent message's image also accept a path relative to the agent's working folder? Owner: @DouweBos

- Should a failed image retry on its own when the connection comes back, or only on Retry? Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ToolCallCard.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ToolCallCard.swift`
- Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/ToolCallCard.kt`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/ToolCallCard.kt`
- Web: `packages/peacock/src/components/ToolResultImage/ToolResultImage.tsx`
- In an agent message, parsing: `clients/apple/ArgusKit/Sources/ArgusKit/Util/MarkdownImageLine.swift`, `clients/android/kit/src/main/kotlin/dev/houwert/argus/kit/util/MarkdownImageLine.kt`, `packages/client-core/src/agentImageLine.ts`
- In an agent message, serving: `packages/host/src/services/agent/localImages.ts`
- In an agent message, Mac: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptImageLineView.swift`; iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/AgentMessageImages.swift`; Android, Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/AgentMessageImages.kt`; Web: `packages/peacock/src/components/AgentMessageImages/AgentMessageImages.tsx`
