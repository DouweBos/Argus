# Shared drafts

An agent's unsent message — its text and attachments — lives on the host, so it follows you between devices: start a message on the Mac, add photos from the iPhone, send it from either.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Image editor](../components/image-editor.md)<br>
**Used by:** the chat composer on every client

## Anatomy

Status: confirmed by @douwe in conversation

1. **Text** — the composer's text, as typed.
2. **Images** — attached images, each with an id and its edits (marks, crop).
3. **Picked elements** — elements picked in the browser or device inspector.

Not shared, kept per device as today: non-image files (they ride the composer, not the draft), the permission mode, model, effort and account picked for the next message, a quoted reply, the caret and selection.

## States

Status: confirmed by @douwe in conversation

| State                                     | What shows                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| No draft                                  | Empty composer on every client                                                   |
| Draft written on another device           | Its text and attachments in the composer, as if typed here                       |
| Another device changes the draft          | The composer updates in place, without stealing focus or moving the caret        |
| Both devices change the text at once      | The later edit wins on both                                                      |
| Images added on two devices at once       | Both sets are kept                                                               |
| Sent from any device                      | The draft clears on every client                                                 |
| Host unreachable (phone offline)          | The phone keeps editing its local copy and pushes it when it reconnects          |
| Agent deleted                             | Its draft is dropped                                                             |

## Rules

Status: confirmed by @douwe in conversation

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a draft saved by one client, when another client opens the same agent, then its composer shows the same text, images and picked elements. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a client editing the draft, when another client adds or removes an image, then the image list changes without touching the text being typed. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a client whose user typed in the last 2 seconds, when another client's text change arrives, then it is held and applied once that client is idle, unless the local text changed since, in which case the local text wins and is pushed. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a message sent from any client, when the host accepts it, then the draft clears on every client. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an offline phone, when it reconnects, then its local edits made while offline are pushed (text last-writer-wins, images merged by id). no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the start composer (a new agent not yet created), then its draft stays on the device, since there is no agent to share it under. no coverage: not built yet

## Interactions

Status: confirmed by @douwe in conversation

- [iPhone] [Android] Given a message being written on the Mac, when the user opens that agent on the phone and attaches photos, then the photos appear in the Mac's composer within a second. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an image added on another device, when the user opens it, then the image editor opens with that device's marks. no coverage: not built yet

## Platform notes

Status: confirmed by @douwe in conversation

- No indicator of which device last changed a draft; the content is the signal.
- No size cap on a draft's images: every image is shared, however large.

## Conformance

Status: confirmed by @douwe in conversation

| Platform      | Status  | Notes |
| ------------- | ------- | ----- |
| Mac           | Missing |       |
| iPhone        | Missing |       |
| iPad          | Missing |       |
| Windows/Linux | Missing |       |
| Android       | Missing |       |
| Web           | Missing |       |

## Open questions

- None.

## Implementations

- Host: `packages/host/src/services/drafts/`
- Mac/iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/ComposerModel.swift`
- Windows/Linux/Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/ComposerModel.kt`
- Web: `clients/argus-web/src/`
