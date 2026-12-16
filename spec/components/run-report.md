# Run report

What a teammate's automation run reported, in the Report card of the run's page: the blocks it sent with `emit_report`, or its markdown when it sent none.

**Level:** component<br>
**Leads:** both<br>
**Uses:** [Reference cards](../composites/reference-cards.md)<br>
**Used by:** the run page

## Anatomy

Status: observed

The blocks in the order the run sent them, 12 points apart:

1. **Heading**: bold text.
2. **Markdown**: rendered as the transcript renders it.
3. **Stats**: a grid of tiles, each a label, a value and an optional signed change (green up, red down).
4. **Table**: a header row and its cells; "No rows." when empty.
5. **List**: a dot per item in its tone, the item's text, accent-coloured when it links somewhere.
6. **Series**: a label, then a bar per value scaled to the largest, with its name and number.
7. **Proposals** and **Sessions**: a title ("Proposal", "3 proposals", "2 sessions touched") over a reference card for each.

## States

Status: observed

| State                        | What shows                                                |
| ---------------------------- | --------------------------------------------------------- |
| Blocks                       | The blocks, as in Anatomy                                 |
| No blocks, markdown          | The markdown alone                                        |
| Neither, the run still going | A spinner and "The report appears when the run finishes." |
| Neither, the run finished    | "This run wrote no report."                               |

## Rules

Status: observed

- The host validates every block before it is stored, so a client renders what arrives without checking it.
- [Mac] [iPhone] [Windows/Linux] [Android] Given a run that sent blocks, when its page shows, then the Report card shows them in order, with any proposals and sessions as reference cards. story `automations/run`, story `automations/run/table`
- [Mac] [iPhone] [Windows/Linux] [Android] Given a run that sent markdown and no blocks, when its page shows, then the card shows the markdown. no coverage: every run fixture sends blocks

## Interactions

Status: observed

- [Mac] [Windows/Linux] Given a report, when the user drags across its text, then it selects and can be copied in part: headings, markdown, stat tiles, table cells, plain list items and series labels. no coverage: the gallery renders still images, and selection isn't tested
- [iPhone] [Android] Given a report, when the user long-presses its text, then the system's copy menu offers it. no coverage: selection isn't tested
- [Mac] [iPhone] [Windows/Linux] [Android] Given a list item that links somewhere, when the user clicks or taps it, then the link opens; it isn't selectable, so the click is never taken for a selection. no coverage: links aren't tested
- [Mac] [iPhone] [Windows/Linux] [Android] Given a proposal or session card, when the user clicks or taps it, then it opens as reference cards do. story `automations/run`

## Platform notes

Status: observed

- **Mac and iPhone:** each block's text selects on its own; a selection can't run from one block into the next, which SwiftUI doesn't do.
- **Windows/Linux and Android:** the whole report is one selection, so it can run across blocks.
- **Web:** has no run page yet.

## Conformance

Status: observed

| Platform      | Status         | Notes                             |
| ------------- | -------------- | --------------------------------- |
| Mac           | Leads          |                                   |
| iPhone        | Leads          |                                   |
| iPad          | Matches        |                                   |
| Windows/Linux | Matches        | A selection can run across blocks |
| Android       | Matches        | A selection can run across blocks |
| Web           | Not applicable | The web client has no run page    |

## Open questions

None.

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ReportBlocksView.swift`, placed by `clients/apple/ArgusDesktop/Automations/RunScreen.swift` and `clients/apple/ArgusRemote/Screens/RunView.swift`
- Android and Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/automations/ReportBlocks.kt`, placed by `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/automations/RunScreen.kt`
- Host: the block validation in `packages/host/src/services/mcp/automationReportTool.ts`
