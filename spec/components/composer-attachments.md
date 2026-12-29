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

- Given any file, when it is dropped on the field or the chat, pasted, or picked with the attach button, then it becomes a chip in the strip: an image file a thumbnail, a video file (mp4, mov, m4v) a video thumbnail, anything else a file chip. Nothing is inserted into the draft's text. no coverage: not yet built
- Given a drop that mixes images and other files, when it lands, then each file becomes its own kind of chip in one go. no coverage: not yet built
- Given a session on another machine, when a non-image file is attached, then it is uploaded to the session's `.argus/attachments` and the chip holds that path; on the same machine the file's own path is used. test `ComposerModelTests.swift#attachFiles`
- Given file and video chips, when the message is sent, then their paths follow the message on one line, `Attached files: @path …`. test `ComposerModelTests.swift#attachedFiles`
- Given a video chip, when the message is sent, then the video goes as a path like any file: the model can't watch it. Frames grabbed with Edit Frame go as images. no coverage: not yet built
- Given a draft shared between devices, then files stay out of it, as [shared drafts](../composites/shared-drafts.md) says. test `ComposerDraftSharingTests.swift#clearsNotFiles`

## Interactions

Status: confirmed by @douwe in conversation 2026-12-29

- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given an image thumbnail, when it is clicked, then the image editor opens. story `composer/attachments/annotated`
- [Mac] [iPhone] [Android] [Web] Given a video thumbnail, when it is clicked, then the image viewer opens on the video, playing. no coverage: not yet built
- [Mac] [iPhone] [Android] [Windows/Linux] [Web] Given any chip, when its × is clicked, then it leaves the strip. story `composer/attachments`

## Platform notes

Status: confirmed by @douwe in conversation 2026-12-29

- **iPhone / Android:** no drop or file paste on the phone composer; files come from Choose File, images also from Photos and the camera.
- **Windows/Linux:** the viewer can't play video, so a video thumbnail opens the video in the default app instead.
- **Web:** gets file chips and uploads for the first time; until now it dropped non-image files.

## Conformance

Status: confirmed by @douwe in conversation 2026-12-29

| Platform      | Status  | Notes                                                                       |
| ------------- | ------- | --------------------------------------------------------------------------- |
| Mac           | Drift   | Dropped and pasted files become `@path` text, not chips; no video thumbnail |
| iPhone        | Drift   | No video thumbnail                                                          |
| iPad          | Drift   | Same as iPhone                                                              |
| Windows/Linux | Drift   | No video thumbnail                                                          |
| Android       | Drift   | No video thumbnail                                                          |
| Web           | Missing | Non-image files are dropped                                                 |

## Open questions

- None.

## Implementations

- Mac and iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/PendingFiles.swift`, `MacChatInputLists.swift`, `PhoneImageAttach.swift`, `ComposerModel+Send.swift`
- Windows/Linux and Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/PendingFiles.kt`, `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/composer/DesktopAttachments.kt`
- Web: `packages/peacock/src/components/ImageAttachmentStrip/ImageAttachmentStrip.tsx`, `clients/argus-web/src/ui/ChatInput.tsx`
