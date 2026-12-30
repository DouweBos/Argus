# Composer attachments

The row of chips above the composer's field: everything attached to the next message. Images, video frames and picked elements go to the model as they are; any other file goes as its path on the session's machine, which the agent opens itself.

**Level:** component<br>
**Leads:** both<br>
**Uses:** the [image editor](image-editor.md), the image viewer, [video frame annotation](video-frame-annotation.md)<br>
**Used by:** the composer on every platform

## Anatomy

Status: confirmed by @douwe in conversation 2026-12-29

1. **Strip**: one row above the field, in the order elements, images, files; it scrolls sideways when it overflows.
2. **Image thumbnail**: the image, square-cropped, with its marks badge when edited. Click opens the image editor.
3. **Video thumbnail**: the video's first frame, square-cropped, with a play badge and its duration. Click opens the image viewer on the video, where it plays and Edit Frame grabs a frame.
4. **File chip**: the file type's icon, the name (middle-truncated) and the size, or "Uploading" while it reaches the session's machine. Click does nothing.
5. **Remove**: an × badge on every chip.

## States

Status: confirmed by @douwe in conversation 2026-12-29

| State           | What shows                                                                    |
| --------------- | ----------------------------------------------------------------------------- |
| Empty           | No strip                                                                      |
| Uploading       | The chip shows "Uploading"; Send waits until every file has its path          |
| Upload failed   | The chip is removed and an error says which file didn't make it               |
| Video, no frame | A video whose first frame can't be read shows a file chip with the video icon |
| Overflowing     | The strip scrolls sideways                                                    |

## Rules

Status: confirmed by @douwe in conversation 2026-12-29

- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given any file, when it is dropped on the field or the chat, pasted, or picked with the attach button, then it becomes a chip in the strip: an image file a thumbnail, a video file (mp4, mov, m4v) a video thumbnail, anything else a file chip. Nothing is inserted into the draft's text. test `ComposerModelTests.swift#droppedFilesBecomeChips`, test `ComposerModelTests.swift#pastedFilesBecomeChips`, test `PendingFilesTest.kt#aVideoWithAFrameShowsAsAVideoAndOneWithoutAsAFile`, test `fileAttachments.test.ts#turns any file into its kind of chip`, test `ChatInput.test.tsx#attaches a picked file as a chip, waits for its upload, then sends its path`, story `composer/attachments`
- [Mac] [Windows/Linux] [Web] Given a drop that mixes images and other files, when it lands, then each file becomes its own kind of chip in one go. test `ComposerModelTests.swift#droppedFilesBecomeChips`, test `DesktopAttachmentsTest.kt#mixedDropSplitsIntoImagesVideosAndFiles`, test `ChatInput.test.tsx#splits a mixed drop into an image thumbnail and a file chip`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given a session on another machine, when a non-image file is attached, then it is uploaded to the session's `.argus/attachments` and the chip holds that path; on the same machine the file's own path is used. test `AttachmentUploadTests.swift`, test `ComposerModelTests.swift#fileUploads`, test `ChatInput.test.tsx#removes a file whose upload fails and names it in an error`
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given file and video chips, when the message is sent, then their paths follow the message on one line, `Attached files: @path …`. test `ComposerModelTests.swift#filesSendAsMentions`, test `ComposerLogicTest.kt`, test `fileAttachments.test.ts#carries the attached files' paths on one line`
- [Mac] [iPhone] [Android] [Windows/Linux] Given a video chip, when the message is sent, then the video goes as a path like any file: the model can't watch it. Frames grabbed with Edit Frame go as images. test `ComposerModelTests.swift#videoSendsAsPath`, test `PendingFilesTest.kt#aVideoSendsAsAPathOnTheAttachedFilesLine`
- [Mac] [iPhone] [Android] [Windows/Linux] Given a video whose first frame can't be read, when it is attached, then it shows as a file chip with the video icon. test `ComposerModelTests.swift#videoWithoutFrame`, test `DesktopAttachmentsTest.kt#mixedDropSplitsIntoImagesVideosAndFiles`, story `composer/attachments`
- [Mac] [iPhone] [Web] Given a draft shared between devices, when a file is attached, then it stays out of the draft, as [shared drafts](../composites/shared-drafts.md) says. test `ComposerSharedDraftTests.swift#filesStayOutOfTheDraft`, test `ComposerSharedDraftTests.swift#remoteSendClears`, test `ChatInput.test.tsx#attaches a picked file as a chip, waits for its upload, then sends its path`

## Interactions

Status: confirmed by @douwe in conversation 2026-12-29

- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an image thumbnail, when it is clicked, then the image editor opens. story `composer/attachments/annotated`
- [Mac] [iPhone] [Web] Given a video thumbnail, when it is clicked, then the image viewer opens on the video, playing. test `ComposerModelTests.swift#openVideo`, test `ChatInput.test.tsx#opens a video chip in the viewer, playing`
- [Android] Given a video thumbnail, when it is tapped, then the video viewer opens on the local file, playing. no coverage: the viewer dialog isn't driven in unit tests
- [Windows/Linux] Given a video thumbnail, when it is clicked, then the video opens in the system's default app. no coverage: opens another app
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given any chip, when its × is clicked, then it leaves the strip. story `composer/attachments`

## Platform notes

Status: confirmed by @douwe in conversation 2026-12-29

- **iPhone / Android:** no drop or file paste on the phone composer; files come from Choose File, images also from Photos and the camera.
- **Windows/Linux:** the viewer can't play video, so a video thumbnail opens the video in the default app instead.
- **Web:** gets file chips and uploads for the first time; until now it dropped non-image files.

## Conformance

Status: confirmed by @douwe in conversation 2026-12-29

| Platform      | Status  | Notes                                                                                            |
| ------------- | ------- | ------------------------------------------------------------------------------------------------ |
| Mac           | Leads   |                                                                                                  |
| iPhone        | Leads   |                                                                                                  |
| iPad          | Matches | Same as iPhone                                                                                   |
| Windows/Linux | Drift   | A portrait video's frame ignores its rotation, so it can show sideways                           |
| Android       | Matches |                                                                                                  |
| Web           | Drift   | The start composer (no session yet) takes images only; SVG and HEIC go as file chips, not images |

## Open questions

- None.

## Implementations

- Mac and iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/PendingFiles.swift`, `VideoPreview.swift`, `MacChatInputLists.swift`, `PhoneImageAttach.swift`, `ComposerModel+Send.swift`
- Windows/Linux and Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/PendingFiles.kt`, `PendingVideoThumbnail.kt`, `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/composer/DesktopAttachments.kt`, `DesktopVideoPreview.kt`, `clients/android/ui/src/androidMain/kotlin/dev/houwert/argus/ui/composer/PhoneVideoPreview.kt`
- Web: `packages/peacock/src/components/ImageAttachmentStrip/ImageAttachmentStrip.tsx`, `FileAttachmentChip.tsx`, `clients/argus-web/src/ui/useFileAttachments.tsx`, `clients/argus-web/src/ui/ChatInput.tsx`
