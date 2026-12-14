# Video frame annotation

Pausing a video linked in a chat reply on the moment that matters, marking it up in the [image editor](image-editor.md), and sending that frame to the agent with the video's name and the frame's time.

**Level:** component<br>
**Leads:** Mac

## Anatomy

Status: observed

1. **Edit Frame** — a button in the video viewer's toolbar, before Open in Default App, shown once the video has loaded.
2. **Image editor** — the [image editor](image-editor.md), titled "Edit Frame", with the frame's label (`recording.mp4 @ 0:07.3`) beside the title.
3. **Composer thumbnail** — the frame joins the session's attachments like any image; its tooltip shows the label.

## States

Status: observed

| State                  | What shows                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------- |
| Video loading          | No Edit Frame button                                                                   |
| Video loaded           | Edit Frame in the toolbar                                                              |
| Grabbing               | The video is paused; Edit Frame is disabled until the sheet opens                      |
| Grab failed            | A beep; the viewer stays as it was                                                     |
| Sheet open             | The frame at its exact time, with its label beside the title                           |
| Done                   | The frame is in the composer with its marks; the viewer stays open on the paused video |
| Cancelled              | Nothing is attached                                                                    |
| Image (not video) open | No Edit Frame button                                                                   |

## Rules

Status: observed

- [Mac] Given a video paused at a time, when a frame is grabbed, then it is the frame showing at that time, not the nearest keyframe. test `VideoFrameTests.swift#captureTiming`
- [Mac] Given a grabbed frame, when it is labelled, then the label is the video's file name and the time as `m:ss.t` (`h:mm:ss.t` past an hour), tenths cut rather than rounded. test `VideoFrameTests.swift#label`
- [Mac] Given a frame in the composer, when the message is sent, then the notes after the message say which image is which frame of which video, numbered marks included. test `ComposerModelTests.swift#videoFrames`
- [Mac] Given several frames grabbed from one video, when the message is sent, then they all ride that one message, each with its own label. test `ComposerModelTests.swift#videoFrames`
- [Mac] Given a frame in the composer's draft, when the app relaunches, then the frame keeps its label and marks. test `ComposerModelTests.swift#videoFrames`
- [Mac] Given a grabbed frame, when the sheet shows, then it is titled Edit Frame with the frame's label beside it. story `composer/image-editor/video-frame`

## Interactions

Status: observed

- [Mac] Given a playing video in the viewer, when the user clicks Edit Frame, then the video pauses and the sheet opens on the frame showing. no coverage: the viewer's video toolbar has no story
- [Mac] Given the sheet, when the user clicks Done (⌘Return), then the frame joins the composer of the session the video belongs to, the caret moves to that composer, and the viewer stays open to grab another frame. no coverage: the hand-off to the composer isn't tested end to end
- [Mac] Given the sheet, when the user clicks Cancel or presses Esc, then nothing is attached. no coverage: the sheet's buttons aren't tested
- [Mac] Given a frame in the composer, when the user clicks its thumbnail, then the same editor reopens to edit it. story `composer/attachments/annotated`

## Platform notes

Status: observed

- **iPhone, Android, Windows/Linux, Web:** not built yet; phase 1 is Mac only. Their viewers play linked videos but have no frame grab.

## Conformance

Status: observed

| Platform      | Status  | Notes                |
| ------------- | ------- | -------------------- |
| Mac           | Leads   |                      |
| iPhone        | Missing | Follow-up to phase 1 |
| iPad          | Missing | Follow-up to phase 1 |
| Windows/Linux | Missing | Follow-up to phase 1 |
| Android       | Missing | Follow-up to phase 1 |
| Web           | Missing | Follow-up to phase 1 |

## Open questions

- Should a frame grab also be possible over a range (a clip from 0:07 to 0:09) rather than a single frame? Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/ImageViewerPanel.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/VideoFrame.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/ImageEditorSheet.swift`
