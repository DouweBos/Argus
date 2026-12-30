# Transcript image

An image in a chat: one attached to a message, or one a tool call returned (a screenshot, an image the agent read). The chat carries only a reference to it; the app fetches the image when it scrolls into view.

**Level:** component<br>
**Leads:** both<br>
**Used by:** [Tool call card](tool-call-card.md), [Simple transcript](simple-transcript.md)

## Anatomy

Status: observed

1. **Frame** — a rounded rectangle at the image's own aspect ratio, capped at the height its place allows (a message attachment, a tool result, a queued message's thumbnail). Its size is known before the image arrives, so the chat doesn't jump when it loads.
2. **Content** — the image, a small spinner while it loads, or the failed state's icon, line and Retry button.

## States

Status: observed

| State                  | What shows                                                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Loading                | The frame in the hover fill at the image's size (80 pt tall when the computer doesn't say its size), a small spinner in the middle |
| Loaded                 | The image, scaled to fit the frame; it opens the image viewer                                                                      |
| Failed                 | The same frame and fill, a warning icon, "Couldn't load image" in secondary text and a Retry button; the frame keeps its size      |
| Failed, narrow frame   | Too thin for the line and button (a portrait screenshot, a thumbnail): the warning icon over a retry icon button, no text          |
| Attached, not yet sent | The image from the device itself, never fetched                                                                                    |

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

## Interactions

Status: observed

- [Mac] [iPhone] Given a loaded image, when the user clicks it, then the image viewer opens at it, paging across the other images in its message or tool result. story `transcript/image-viewer-file`
- [Mac] [iPhone] Given a failed image, when the user clicks Retry, then it shows Loading and fetches again. no coverage: tapping isn't driven in a story

## Platform notes

Status: observed

- **Phones:** the disk cache is the app's caches folder, which the system may clear when space runs low; the image is fetched again when next shown.
- **Web:** the disk cache is the browser's Cache Storage for the page's origin.
- **Web:** a message's 32 px attachment thumbnails are too small even for the narrow failed state, so a failed one shows only the warning icon, which is itself the Retry button.

## Conformance

Status: observed

| Platform      | Status  | Notes                 |
| ------------- | ------- | --------------------- |
| Mac           | Leads   |                       |
| iPhone        | Leads   |                       |
| iPad          | Matches | The iPhone app's view |
| Windows/Linux | Matches |                       |
| Android       | Matches |                       |
| Web           | Matches |                       |

## Open questions

- Should a failed image retry on its own when the connection comes back, or only on Retry? Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ToolCallCard.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ToolCallCard.swift`
- Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/ToolCallCard.kt`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/ToolCallCard.kt`
- Web: `packages/peacock/src/components/ToolResultImage/ToolResultImage.tsx`
