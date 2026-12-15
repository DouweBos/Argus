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

| State                                | What shows                                                                |
| ------------------------------------ | ------------------------------------------------------------------------- |
| No draft                             | Empty composer on every client                                            |
| Draft written on another device      | Its text and attachments in the composer, as if typed here                |
| Another device changes the draft     | The composer updates in place, without stealing focus or moving the caret |
| Both devices change the text at once | The later edit wins on both                                               |
| Images added on two devices at once  | Both sets are kept                                                        |
| Sent from any device                 | The draft clears on every client                                          |
| Host unreachable (phone offline)     | The phone keeps editing its local copy and pushes it when it reconnects   |
| Agent deleted                        | Its draft is dropped                                                      |

## Rules

Status: confirmed by @douwe in conversation

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a draft on the host, when clients write to it, then its text is last-writer-wins with a climbing revision, its images are kept once per id, it survives a host restart, a send the host accepts clears it, and deleting the agent's session drops it. test `store.test.ts#takes the last text written, bumping its revision and naming the writer` test `store.test.ts#keeps images from two devices, each once, and sends only the new ones` test `store.test.ts#survives a restart` test `store.test.ts#clears on send, keeping the revision climbing` test `store.test.ts#drops the drafts of a deleted session`
- [Mac] [iPhone] [iPad] Given a draft saved by one client, when another client opens the same agent, then its composer shows the same text, images and picked elements. test `ComposerSharedDraftTests.swift#opening an agent shows the draft another device saved: its text, images with their marks, and elements` test `ComposerDraftMappingTests.swift#image edits round-trip through the wire shape, through JSON too, without loss`
- [Windows/Linux] [Android] Given a draft saved by one client, when another client opens the same agent, then its composer shows the same text, images and picked elements. test `ComposerDraftSharingTest.kt#opening an agent shows the draft another client saved, marks included` test `ComposerDraftWireTest.kt#an image's edits survive the round trip through the wire`
- [Web] Given a draft saved by one client, when another client opens the same agent, then its composer shows the same text and images; picked elements are kept but not shown (see Platform notes). test `composerDrafts.test.ts#shows the draft another client saved when the composer opens` test `ChatInput.test.tsx#opens on the draft another device saved`
- [Mac] [iPhone] [iPad] Given a client editing the draft, when another client adds or removes an image, then the image list changes without touching the text being typed. test `ComposerSharedDraftTests.swift#another device adding or removing an image leaves the text being typed alone`
- [Windows/Linux] [Android] Given a client editing the draft, when another client adds or removes an image, then the image list changes without touching the text being typed. test `ComposerDraftSharingTest.kt#another client's image add and remove leave the text being typed alone`
- [Web] Given a client editing the draft, when another client adds or removes an image, then the image list changes without touching the text being typed. test `composerDrafts.test.ts#adds and removes another client's images without touching the typed text`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a client whose user typed in the last 2 seconds, when another client's text change arrives, then it is held and applied once that client is idle, unless the local text changed since, in which case the local text wins and is pushed. A held change that this client's own later write overtook is dropped. test `composerDraftSync.test.ts#holds a remote change while the user types, then applies it if nothing changed here` test `composerDraftSync.test.ts#lets the local text win when it changed while held` test `composerDraftSync.test.ts#drops a held change that this client's own later write overtook` test `ComposerDraftSyncTests.swift#lets the local text win when it changed while held` test `ComposerDraftSyncTest.kt#drops a held change that this client's own later write overtook`
- [Mac] [iPhone] [iPad] Given a held or idle remote text change, when it is applied, then the caret stays put (clamped) and focus doesn't move. test `ComposerSharedDraftTests.swift#a change from another device while typing is held, then applied in place without moving the caret` test `ComposerSharedDraftTests.swift#text typed here after a held change wins and is pushed once the user is idle`
- [Windows/Linux] [Android] Given a held or idle remote text change, when it is applied, then the caret stays put (clamped) and focus doesn't move. test `ComposerDraftSharingTest.kt#a remote text change waits while the user types, then lands without moving the caret` test `ComposerDraftSharingTest.kt#local text that changed while a remote change was held wins and is pushed`
- [Web] Given a held or idle remote text change, when it is applied, then the caret stays put (clamped) and focus doesn't move. test `ChatInput.test.tsx#applies another device's text in place, keeping the caret` test `ChatInput.test.tsx#never focuses the composer for another device's text`
- [Mac] [iPhone] [iPad] Given a message sent from any client, when the host accepts it, then the draft clears on every client; a local command or a redirect that sends nothing to this agent clears the shared draft itself. test `ComposerSharedDraftTests.swift#a send from another device clears text, images and elements here, not files` test `ComposerSharedDraftTests.swift#sending drops the pending push and leaves the clear to the host` test `ComposerSharedDraftTests.swift#a local /command clears the shared draft itself, since nothing is sent`
- [Windows/Linux] [Android] Given a message sent from any client, when the host accepts it, then the draft clears on every client. test `ComposerDraftSharingTest.kt#sending clears here and leaves the host's copy to the host` test `ComposerDraftSharingTest.kt#a message sent from another device clears this composer`
- [Web] Given a message sent from any client, when the host accepts it, then the draft clears on every client. test `composerDrafts.test.ts#clears text, images and any pending push on a cleared event` test `ChatInput.test.tsx#clears on send and leaves clearing the shared copy to the host`
- [Mac] [iPhone] [iPad] Given an offline phone, when it reconnects, then its local edits made while offline are pushed (text last-writer-wins, images merged by id). test `ComposerSharedDraftTests.swift#edits made offline are pushed on reconnect: text last-writer-wins, images merged by id` test `ComposerDraftStoreTests.swift#an agent.composer_draft event and a reconnect reach the open composer`
- [Windows/Linux] [Android] Given an offline phone, when it reconnects, then its local edits made while offline are pushed (text last-writer-wins, images merged by id). test `ComposerDraftSharingTest.kt#edits made offline are pushed when the connection comes back` test `ComposerDraftSharingTest.kt#an image removed here while offline is removed from the host on reconnect`
- [Web] Given an offline tab, when it reconnects, then its local edits made while offline are pushed (text last-writer-wins, images merged by id). test `composerDrafts.test.ts#pushes what was typed offline when the connection comes back` test `composerDraftSync.test.ts#pushes what an offline device wrote: its text, new images, removals and edits`
- [Mac] [iPhone] [iPad] Given the start composer (a new agent not yet created), when the user types or attaches, then its draft stays on the device, since there is no agent to share it under. test `ComposerSharedDraftTests.swift#the start composer keeps its draft on the device`
- [Windows/Linux] [Android] Given the start composer (a new agent not yet created), when the user types or attaches, then its draft stays on the device, since there is no agent to share it under. test `ComposerDraftSharingTest.kt#the start composer keeps its draft on the device`
- [Web] Given the start composer (a new agent not yet created), when the user types or attaches, then its draft stays on the device, since there is no agent to share it under. test `useStartComposer.test.ts#keeps its draft on the device: there is no agent to share it under`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a host without shared drafts, when the composer opens or changes, then it keeps its draft on the device, quietly. test `ComposerSharedDraftTests.swift#a host without shared drafts leaves the composer local, quietly` test `ComposerDraftSharingTest.kt#a host without shared drafts leaves the composer local and quiet` test `composerDrafts.test.ts#keeps the draft in this tab, quietly, on a host without shared drafts`

## Interactions

Status: confirmed by @douwe in conversation

- [iPhone] [Android] Given a message being written on the Mac, when the user opens that agent on the phone and attaches photos, then the photos appear in the Mac's composer within a second. test `concurrency.test.ts#gives every subscribed client a draft change` test `ComposerSharedDraftTests.swift#images, edits and elements go up at once`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an image added on another device, when the user opens it, then the image editor opens with that device's marks. test `ComposerDraftMappingTests.swift#an image keeps its id, edits and source on the wire` test `ComposerDraftMappingTest.kt#a pending image and its edits survive the shared draft` test `composerDrafts.test.ts#pushes an image's edits with stable stroke ids, and takes another client's`

## Platform notes

Status: confirmed by @douwe in conversation

- No indicator of which device last changed a draft; the content is the signal.
- No size cap on a draft's images: every image is shared, however large.
- On the web there is no element picking, so picked elements from another device are kept and passed on but not shown in its composer.
- Huddle guests never see or write the owner's draft; their composer stays on their device.
- Images attached on the web now stay with the agent's draft across switches and reloads, as on the native apps.

## Conformance

Status: confirmed by @douwe in conversation

| Platform      | Status  | Notes                                                |
| ------------- | ------- | ---------------------------------------------------- |
| Mac           | Matches |                                                      |
| iPhone        | Matches |                                                      |
| iPad          | Matches | Same composer as the iPhone, sends `ipad`            |
| Windows/Linux | Matches |                                                      |
| Android       | Matches |                                                      |
| Web           | Matches | Picked elements kept, not shown (see Platform notes) |

## Open questions

- None.

## Implementations

- Host: `packages/host/src/services/composerDrafts/store.ts`; wire models in `packages/remote-protocol/src/models/composerDrafts.ts`
- Shared rules: `packages/client-core/src/composerDraftSync.ts`
- Mac/iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/ComposerModel+SharedDraft.swift`, `clients/apple/ArgusCore/Sources/ArgusCore/Agents/ComposerDraftSync.swift`
- Windows/Linux/Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/ComposerDraftSharing.kt`, `clients/android/core/src/main/kotlin/dev/houwert/argus/core/drafts/ComposerDraftSync.kt`
- Web: `clients/argus-web/src/stores/composerDrafts.ts`, `clients/argus-web/src/ui/useSharedDraft.ts`
