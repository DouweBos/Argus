# Reference cards

What an agent's message mentions, drawn as live cards under it: the agents, sessions, proposals, pull requests, Linear issues and automation runs it links with `argus://`. The links stay pills in the text, and the cards under the message show where each thing stands and what you can do with it. Appears under every assistant message in a transcript (coding agents, orchestrators, teammates, the Assistant) and in automation reports.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** entity pill, [Actions run card](../components/actions-run-card.md), proposal card, session card, agent row, issue card, pull request state, run history row

## Anatomy

Status: observed

1. The message's markdown, with each `argus://` link drawn inline as a pill (icon for its kind, then its text).
2. Under the message, set a little further from its last line than the text's own line spacing, in the order the links first appear in it, one card per distinct entity of a card kind:
   - **Agent**: status dot, the agent's name, last activity time (or what it waits on), and the session it runs in.
   - **Session**: the session card: name, branch, status, changed files.
   - **Proposal**: the proposal card, with its actions (Start / Accept, Dismiss and the rest) when this device has control.
   - **Pull request**: `#482` and title, state (open, draft, merged, closed) as a badge in GitHub's colours (green, grey, purple, red), checks summary and review state.
   - **Issue**: identifier, title, status and assignee.
   - **Run**: the run row: status, automation name, when it ran, duration and the report's headline.
   - **Actions run** (confirmed by @DouweBos): the [Actions run card](../components/actions-run-card.md), live until the run finishes; a pull request card grows the same job rows while its checks are pending or failing.
3. When there are more than 6, a "N more" row after the sixth, which expands the rest in place.

Commits, branches, teammates, automations, devices and screens get a pill only, never a card.

## States

Status: observed

| State               | What shows                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| No card-kind links  | Nothing under the message.                                                                                               |
| Loading             | A placeholder of the card's height (no spinner), so the transcript doesn't jump when the data arrives.                   |
| Loaded              | The card, kept live: a status change (agent finishes, PR checks go green, proposal accepted) updates it in place.        |
| Gone                | One compact muted row: the kind's icon, the link's text, and "No longer available". Not clickable.                       |
| Excluded            | The thing whose screen this transcript is on (the agent's own session or the agent itself) gets no card; its pill stays. |
| Duplicate           | Two links to the same thing (same agent, same PR) make one card, at the first link's position.                           |
| Monitor-only device | Proposal cards show without actions, as everywhere else.                                                                 |
| Streaming           | Cards appear once the message is finished, not while it streams.                                                         |

## Rules

Status: observed

- Cards only for agent, session, proposal, pull request, issue and run. Everything else stays a pill, so a message never turns into a wall of cards.
- Each card looks up its own data by id from what the app already holds; a link's text is only the fallback label.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a message that links two agents, a pull request and an issue, and links one agent twice, when it shows, then one card per thing appears under it in the order they are first mentioned. story `transcript/references`, test `entityLink.test.ts#lists each card-kind link once`, test `EntityLinkTests.swift#listsEachCardKindLinkOnceInOrder`, test `EntityLinkTest.kt#extractsEachCardKindLinkOnceInOrder`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a link inside a code span or code block, or to the transcript's own agent or session, when the message shows, then it gets no card. test `entityLink.test.ts#skips links in code and the one excluded`, test `EntityLinkTests.swift#skipsLinksInCodeAndTheOneExcluded`, test `EntityLinkTest.kt#skipsLinksInCodeAndTheExcludedOne`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a link to a commit or a branch, when the message shows, then it is a pill with a commit or branch icon and gets no card. test `EntityLinkTest.kt#gitKindsGetNoCard`, test `entityLink.test.ts#argus://sessions/s1/git/history?commit=abc1234`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a message that links more than 6 card-kind things, when it shows, then 6 cards show and a "N more" row expands the rest in place. no coverage: no story has more than 6 references
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run report with a proposals or sessions block, when it shows, then those are the same cards as under a message. story `transcript/references`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a pull request card, when it comes on screen, then it reads the pull request again rather than showing a copy held from earlier, and keeps reading it every 30 seconds while it is open and on screen, so draft, ready, merged and closed stay current. no coverage: a read over time, which the gallery's still renders can't show
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an agent's message with a bare `#5`, when its turn ends, then the host links it to the project's pull request only when the project has one GitHub remote, GitHub has a pull request with that number (not an issue or nothing), and no numbered list item in the message or the prompt it answers is item 5. test `linkReferences.test.ts#links a bare #n only when it is a known pull request`, test `linkReferences.test.ts#skips numbers that also number a list item`; the check on GitHub has no coverage
- [Web] Given a PR or issue the app already holds, when its pill's text is only `#482` or `ARG-311`, then the pill adds the title. no coverage: no test of pill labels yet

## Interactions

Status: observed

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a reference card, when the user clicks or taps it, then the thing's screen opens, like its pill. no coverage: card navigation isn't tested yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a proposal card on a device with control, when the user starts or dismisses it, then the proposal is acted on as from the inbox. story `transcript/references`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a card or pill in a chat, when tapped, then its screen opens on top of the current one, and Back returns to the chat. no coverage: the phones' routers drive live navigation stacks no unit test target reaches
- [Mac] [Web] Given a card, when the user tabs to it and presses Return, then its screen opens. no coverage: keyboard steps aren't tested yet

## Platform notes

Status: observed

- **Web:** a proposal card opens from its title rather than the whole card, since its body holds the actions.
- **iPhone:** the Assistant sheet shows pills only, no cards yet.
- **iPad:** a link to another session or its agent moves the sidebar's selection, which starts the detail column afresh, so Back there doesn't return to the chat.

- **Mac, Windows/Linux, web:** cards are capped at the transcript's reading width.
- **iPhone, Android:** cards are full width under the bubble.

## Conformance

Status: observed

| Platform      | Status     | Notes                                          |
| ------------- | ---------- | ---------------------------------------------- |
| Mac           | Leads      |                                                |
| iPhone        | Leads      | Drift: the Assistant sheet shows no cards yet. |
| iPad          | Unverified |                                                |
| Windows/Linux | Matches    |                                                |
| Android       | Matches    |                                                |
| Web           | Matches    |                                                |

## Open questions

- Should the agent card show the agent's task (the first line of what it was asked)? The clients don't receive it today. Owner: the engineer.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/MacReferenceCards.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/ReferenceCards.swift`
- iPhone/iPad: `clients/apple/ArgusRemote/Screens/PhoneReferenceCards.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/ReferenceCards.swift`
- Windows/Linux, Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/ReferenceCards.kt`
- Web: `packages/peacock/src/components/ReferenceCards/`, `clients/argus-web/src/ui/transcript/`
