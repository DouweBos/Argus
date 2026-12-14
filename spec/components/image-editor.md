# Image editor

Editing an image attached to the composer before it goes to the agent: rotate and crop it to what matters, black out what the agent shouldn't see, and mark it up with numbered pins, boxes and arrows, a note on each, plus freehand strokes. Replaces the Annotate Image sheet; a grabbed video frame opens the same editor (see [video frame annotation](video-frame-annotation.md)).

**Level:** component<br>
**Leads:** Mac (desktop and web follow it), iPhone (Android follows it)

## Anatomy

Status: confirmed by @DouweBos in conversation, 2026-12-14

1. **Title** — "Edit Image" ("Edit Frame", with the frame's label beside it, for a grabbed video frame).
2. **Tools** — a segmented control: Crop, Pin, Box, Arrow, Draw, Redact. Pin is selected when the editor opens.
3. **Rotate** — a Rotate Left button (90° counter-clockwise) beside the tools; it rotates the image with its crop and marks.
4. **Canvas** — the image scaled to fit, never up past its own size; shows the cropped image in every tool but Crop.
5. **Crop frame** (Crop tool) — the whole image dimmed outside a frame with corner and edge handles; drag a handle to resize, drag inside to move. An aspect menu: Free, Original, 1:1, 16:9, 4:3. Reset sets the frame back to the whole image.
6. **Mark list** — a numbered row per pin, box and arrow with its kind, a note field and a remove button; redactions and strokes are not listed. An empty hint when there are none.
7. **Footer** — the current tool's hint (or the cut-marks warning), Undo, Redo, Clear All, Cancel, Done (⌘Return).

On iPhone and Android the editor is a full-screen sheet: tools in a bottom bar, the mark list in a collapsible drawer under the canvas, Cancel and Done in the navigation bar. The iPad gets the Mac's sheet, laid out as above.

### Tools

Status: confirmed by @DouweBos in conversation, 2026-12-14

| Tool   | Gesture                               | Drawn on the sent image                         | Numbered, with a note |
| ------ | ------------------------------------- | ----------------------------------------------- | --------------------- |
| Crop   | Drag the frame's handles or the frame | Only the pixels inside are sent                 | No                    |
| Pin    | Click/tap                             | A numbered badge                                | Yes                   |
| Box    | Drag                                  | A rectangle, its badge at the top-left          | Yes                   |
| Arrow  | Drag from tail to head                | A line with an arrowhead, its badge at the tail | Yes                   |
| Draw   | Drag                                  | A freehand stroke                               | No                    |
| Redact | Drag                                  | A solid black rectangle                         | No                    |

Everything is drawn in the mark colour (the same in both themes) except redactions, which are black.

## States

Status: confirmed by @DouweBos in conversation, 2026-12-14

| State                  | What shows                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------- |
| No edits               | The whole image; Undo and Clear All disabled                                           |
| Crop tool              | The full image with the crop frame; marks, strokes and redactions dimmed, not editable |
| Cropped                | Every other tool shows only the cropped region                                         |
| Marks outside the crop | The footer warns "2 marks are outside the crop"; they are dropped on Done              |
| Cancelled              | The attachment is as it was before the editor opened                                   |

## Rules

Status: confirmed by @DouweBos in conversation, 2026-12-14

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given edits, when the message is sent, then they apply in this order: rotate, redact, crop, then strokes and marks are drawn; the agent gets the result at full resolution, a JPEG staying a JPEG. test `ImageEditsTests.swift#flattenOrder`, test `flatten.test.ts#rotates, redacts, crops, then draws`, test `flatten.test.ts#keeps a JPEG a JPEG`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a redaction, when the message is sent, then the pixels under it never leave the device: the sent image has them painted black, and the original bytes are not sent alongside. test `ImageEditsTests.swift#redaction`, test `flatten.test.ts#rotates, redacts, crops, then draws`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an edited image, when the editor reopens, then the original image is there with its rotation, crop, marks, strokes and redactions as left: nothing is baked in before send. test `ComposerModelTests.swift#annotatedImage`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given numbered marks, when the message is sent, then their notes go out after the message as today, `Pin`, `Box` or `Arrow` per line; an image with only a crop, rotation, strokes or redactions sends no notes. test `ComposerModelTests.swift#croppedAndRedacted`, test `imageEdits.test.ts#matches the Mac's format`, test `imageEdits.test.ts#leaves a crop or redaction alone`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an edited image in the composer, when its thumbnail shows, then it shows the edited image (rotated, cropped, redacted) with its mark count. story `composer/attachments/annotated`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a crop smaller than 16 px on a side, when the user lets go, then the frame snaps back to its last valid size. test `ImageEditsTests.swift#cropMinimum`, test `imageEdits.test.ts#keeps the last valid frame below 16 px`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a box, arrow, stroke or redaction shorter than 6 px, when the user lets go, then nothing is added (a slip, not a mark). test `ImageEditsTests.swift#slips`, test `imageEdits.test.ts#treats short drags as slips`
- [iPad] Given an image to edit on an iPad, when the editor opens, then it is the Mac's sheet (header with the tools, the mark list in a right column, the footer with Cancel and Done), not the iPhone's full-screen editor; in a compact-width window (Slide Over, a narrow split) it falls back to the iPhone's editor. story `composer/image-editor` (iPad)
- [iPad] Given the sheet, when the user swipes it down, then nothing happens: a drag belongs to the canvas, and only Cancel or Esc drops the edits. no coverage: gestures aren't tested on a device
- [Mac] [iPhone] Given an edited image in the composer's draft, when the app relaunches, then its edits survive with the draft, drafts saved before the editor included. test `ComposerModelTests.swift#oldDraftMarks`

### Data

Status: confirmed by @DouweBos in conversation, 2026-12-14

All coordinates are fractions (0…1, top-left origin) of the rotated, uncropped image, so the crop can change without moving anything. One image's edits: `rotation` (0, 90, 180, 270, counter-clockwise), `crop` (a rect, or none), `marks` (pin, box, arrow: `x`, `y`, `width`, `height`, `note`; an arrow's tail is `x, y` and its head `x + width, y + height`), `strokes` (point lists), `redactions` (rects). Rotating remaps every coordinate. The badge size and line width scale with the sent image's shorter side as today.

## Interactions

Status: confirmed by @DouweBos in conversation, 2026-12-14

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an image in the composer, when the user clicks/taps its thumbnail, then the editor opens; its tooltip and context menu say Edit Image. story `composer/attachments/annotated`
- [Mac] [iPad] [Windows/Linux] [Web] Given the editor, when the user presses C, P, B, A, D or R outside a note, then that tool is selected; ⌘Z / ⇧⌘Z (Ctrl on Windows/Linux) undo and redo the last edit, while a focused note keeps its own text undo. no coverage: the sheet's keys aren't tested (undo itself is, in `ImageEditsTests.swift#undoRedo`)
- [Mac] [iPad] [Windows/Linux] [Web] Given the Crop tool, when the user presses Return, then the crop is applied and the Pin tool is selected. no coverage: the sheet's key handling isn't tested
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the editor, when the user clicks Done (⌘Return on desktop), then the edits are kept; Cancel or Esc drops them. test `ImageEditsTests.swift#marksOutsideCrop`
- [iPhone] [iPad] [Android] Given the canvas, when the user pinches, then it zooms and pans with two fingers; one finger always draws with the current tool. no coverage: gestures aren't tested on a device

## Platform notes

Status: confirmed by @DouweBos in conversation, 2026-12-14

- **Mac and Windows/Linux:** a sheet with the mark list in a right column.
- **iPad:** the Mac's sheet (the same view, from ArgusUI), page-sized; its keyboard shortcuts work with a hardware keyboard, the pointer draws like a finger, and two fingers still pinch to zoom and pan as on the iPhone. A swipe down never dismisses it.
- **Web:** a Peacock `Dialog`, laid out as on the Mac; the canvas draws with Peacock components (no inline SVG in the app).
- **iPhone, Android:** full screen, as in Anatomy. Draft persistence of edits follows each platform's existing composer draft.
- **iPhone:** Rotate Left, Undo, Redo and Clear All sit in a row above the mark drawer, with the tool's hint, or in Crop the aspect menu (with Reset); the cut-marks warning gets its own line above it; a grabbed frame's label is the navigation bar's subtitle. (observed)
- **Mac:** in Crop, the aspect menu and Reset join the header beside the tools. (observed)

## Conformance

Status: confirmed by @DouweBos in conversation, 2026-12-14

| Platform      | Status  | Notes                                                                                                      |
| ------------- | ------- | ---------------------------------------------------------------------------------------------------------- |
| Mac           | Leads   |                                                                                                            |
| iPhone        | Leads   |                                                                                                            |
| iPad          | Matches | The Mac's sheet; falls back to the iPhone's editor in a compact-width window                               |
| Windows/Linux | Matches | Ctrl+Y also redoes, as elsewhere on Windows                                                                |
| Android       | Matches | A long press on the thumbnail offers Edit Image and Remove                                                 |
| Web           | Matches | Also opens from the start composer; no draft persistence, as the web composer keeps no images in its draft |

## Open questions

None.

## Implementations

- Shared (Mac and iPhone): `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/ImageEdits.swift` (the data), `ImageMarks.swift` (applying it on send), `ImageEditorModel.swift` (tools, crop, undo), `ImageEditorCanvas.swift`, `ImageEditorMarkList.swift`
- Mac and iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/ImageEditorSheet.swift`, `MacChatInputLists.swift` (the Mac's thumbnail); the iPad's pinch in `ImageEditorZoom.swift`
- iPhone: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/PhoneImageEditor.swift`, `PhoneImageAttach.swift` (the thumbnail)
- Android and Windows/Linux: the edits and notes in `clients/android/core/src/main/kotlin/dev/houwert/argus/core/images/ImageEdits.kt`; flattening, the canvas and the editor's state in `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/imageeditor/` (`ImageEditor.android.kt` full screen, `ImageEditor.desktop.kt` the dialog); the composer sends through `ComposerModelSend.kt`
- Shared model (web): `packages/client-core/src/imageEdits/` — edits, rotation, crop geometry, undo history, notes text
- Web: `clients/argus-web/src/ui/imageEditor/ImageEditorDialog.tsx`, flattening in `clients/argus-web/src/lib/imageEditor/flatten.ts`; canvas `packages/peacock/src/components/ImageEditorCanvas/`
