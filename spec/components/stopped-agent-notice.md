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

## Conformance

Status: observed

| Platform      | Status  | Notes |
| ------------- | ------- | ----- |
| Mac           | Leads   |       |
| iPhone        | Leads   |       |
| iPad          | Matches |       |
| Windows/Linux | Matches |       |
| Android       | Matches |       |
| Web           | Matches |       |
