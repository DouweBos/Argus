# Stopped agent notice

The card above the composer when an agent's process is gone: why it stopped and what to do next. The words are shared by every client.

**Level:** component<br>
**Leads:** both<br>
**Used by:** the agent's chat

## Anatomy

Status: observed

1. **Title**: the stop reason in a few words ("The agent was killed", "Usage limit reached").
2. **Detail**: one or two sentences on the cause and the next step.
3. **Action**: Resume when the conversation can pick up again, Start New Agent when it can't.

## States

Status: observed

| Reason      | Title                             | Detail when resumable                                                   |
| ----------- | --------------------------------- | ----------------------------------------------------------------------- |
| Disk full   | The disk is full                  | Ran out of disk space; free some, then resume.                          |
| Usage limit | Usage limit reached               | Stopped at the plan's usage limit; resume once it resets.               |
| Signed out  | Signed out of Claude              | The account needs signing in again; sign in from Settings, then resume. |
| Killed      | The agent was killed              | Its process was ended from outside Argus.                               |
| Crashed     | The agent crashed                 | Its process exited with an error.                                       |
| Exited      | The agent exited                  | Its process ended on its own.                                           |
| None given  | The agent stopped (with an error) | No detail.                                                              |

Not resumable: the detail says it stopped before its conversation started and offers Start New Agent (the disk-full variant says to free space first).

## Rules

Status: observed

- **Resumable means the runner named a conversation.** The host reports the runner's session id (`runner_session_id`) for as long as it knows the agent, running or stopped; a stopped agent's status keeps it. Only an agent whose runner never named one reads as "before its conversation started".
- The reason comes from the host's `stop_reason`; a client that doesn't know a reason shows the generic title.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a stopped agent with a known reason and a conversation, when the notice shows, then it has that reason's title and detail from States and offers Resume. test `StoppedAgentNoticeTests.swift#reasons`, test `AgentStopNoticeTest.kt#eachReasonHasItsTitleAndDetail`, test `agentStop.test.ts#explains a known reason and offers resume`, story `composer/stopped/resumable`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a stopped agent whose runner never named a conversation, when the notice shows, then it says it can't be resumed and offers Start New Agent. test `StoppedAgentNoticeTests.swift#cantResume`, test `AgentStopNoticeTest.kt#withoutAConversationItCantResume`, test `agentStop.test.ts#can't resume before the conversation started`, story `composer/stopped/not-resumable`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a full disk before the conversation started, when the notice shows, then it still says to free up space first. test `StoppedAgentNoticeTests.swift#diskFullCantResume`, test `AgentStopNoticeTest.kt#aFullDiskThatCantResumeStillSaysToFreeSpace`, test `agentStop.test.ts#still says to free up space when a full disk can't be resumed`, story `composer/stopped/disk-full`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given no reason from the host, when the notice shows, then its title reads by status ("The agent stopped" or "The agent stopped with an error") with no detail. test `StoppedAgentNoticeTests.swift#noReason`, test `AgentStopNoticeTest.kt#noReasonOrAnUnknownOneFallsBackOnTheStatus`, test `agentStop.test.ts#falls back on the status when the host gave no reason`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a running agent, when the composer shows, then there is no notice. test `StoppedAgentNoticeTests.swift#running`, test `AgentStopNoticeTest.kt#aLiveAgentHasNone`, test `agentStop.test.ts#is null while the agent is alive`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an agent that was killed after its runner named a conversation, when its status is read, then it keeps that conversation and reads as resumable. test `agentStatusProject.test.ts#keeps the runner's session once the agent stopped`

## Interactions

Status: observed

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a resumable notice, when the user sends a message, then the agent resumes first and the message goes to it. test `ComposerModelTests.swift#sendResumes`, test `ComposerModelTest.kt#sending to a resumable stopped agent resumes it first, then sends`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a resume the host refuses, when it fails, then the draft stays and the card shows why under its detail. test `ComposerModelTests.swift#resumeRefused`, test `ComposerModelTest.kt#a failed resume keeps the draft and says why`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a notice that can't resume, when the composer shows, then it takes no input and the card offers Start New Agent, which starts a new agent in the session in its place. test `ComposerModelTests.swift#stopped`, test `ComposerModelTest.kt#a stopped agent that can't resume takes no input and offers a new agent`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given Resume or Start New Agent clicked, when it is in flight, then the button reads Resuming or Starting with a spinner and is disabled. story `composer/stopped/resumable`
- [Web] Given a resumable notice, when the user sends or clicks Resume, then the agent resumes first; a failure shows under the detail. no coverage: the web composer's resume isn't tested
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a client without control, when the notice shows, then it has no action. no coverage: the stories run with control

## Platform notes

Status: observed

- **Mac:** the action sits to the right of the text.
- **iPhone, iPad, Android, Windows/Linux:** the action sits under the text, since beside it a phone's width leaves the detail a word a line.
- **Apple and Android:** a full disk gets a drive icon, every other reason a warning icon, all in the warning tone.
- **Web:** Peacock's callout card, warning-toned for a stop the user can fix (disk, usage limit, sign-in) and error-toned otherwise, with a warning icon for every reason.

## Conformance

Status: observed

| Platform      | Status  | Notes                                                                      |
| ------------- | ------- | -------------------------------------------------------------------------- |
| Mac           | Leads   |                                                                            |
| iPhone        | Leads   |                                                                            |
| iPad          | Matches |                                                                            |
| Windows/Linux | Matches | The action sits under the text, as on Android, not beside it as on the Mac |
| Android       | Matches |                                                                            |
| Web           | Drift   | Error tone for a kill, crash or exit, and no drive icon for a full disk    |

## Open questions

- Should the web drop the error tone and show the drive icon for a full disk, as the Mac and the phones do? Douwe.

## Implementations

- Words (Mac, iPhone, iPad): `clients/apple/ArgusCore/Sources/ArgusCore/Agents/StoppedAgentNotice.swift`; the card `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/StoppedAgentCard.swift`, resuming in `ComposerModel+Resume.swift`
- Android and Windows/Linux: words in `clients/android/core/src/main/kotlin/dev/houwert/argus/core/agents/AgentStopNotice.kt`; the card `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/StoppedAgentCard.kt`
- Web: words in `packages/client-core/src/agentStop.ts`; the card `packages/peacock/src/components/AgentStoppedCard/`, wired by `clients/argus-web/src/ui/useAgentStop.tsx`
- Host: the runner session on a stopped agent's status in `packages/host/src/services/remote/capabilities.ts`
