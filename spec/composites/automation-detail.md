# Automation detail

`/automations/:automationId[/:section]`: one automation or teammate duty. Its Overview answers "what does it do, and is it working?"; its settings pages answer "how is it set up?".

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Teammates list](teammates-list.md)

## Anatomy

Status: confirmed by @douwe in conversation

On the window canvas, never a grey grouped form. The page list on the left (desktop) and the page share one background, divided by a hairline.

**Toolbar:** enable switch, Run Now, the owning teammate (when a duty), More (Duplicate, Move to teammate, Delete). On a settings page with unsaved changes, Save Changes (primary) joins them; otherwise there is no Save button.

**Page list:** Overview, then five settings pages, each with what it's set to now:

1. **Instructions**: name, description, playbook, extra instructions.
2. **Schedule**: trigger, then Before each run (precheck, continue conversation).
3. **Scope**: projects, signal sources.
4. **Behaviour**: autonomy and guardrails, runner and model, reporting.
5. **Memory**.

**Overview**, a readable column at most 880pt wide:

1. **Header**: an icon tile (the owning teammate's avatar for a duty), the name as the page title, and one sentence of what it does, built from its settings: _"At 9:00 on weekdays, in Argus and conductor, reads GitHub issues and proposes what's worth picking up."_ The trigger, projects, sources and autonomy are links to their settings page.
2. **Status line**, under the header, with one trailing action:
   - Running: pulsing dot, "Running now · 3m", Open.
   - Scheduled: "Next run tomorrow at 9:00"; hovering shows the next five.
   - On a trigger: "Runs when a Linear issue is assigned to you".
   - Paused: "Paused", Turn On.
   - Last run failed: warning tone, "Last run failed: <reason>", Open Run.
3. **Run strip**: the last 30 runs as small bars, oldest left, coloured by outcome (success, failed, skipped, cancelled, running), height by duration. Under it, one line: "26 succeeded · 2 failed · 2 skipped · $12.40". Hovering a bar shows that run, clicking opens it.
4. **Track record** (only when it has proposed something): a funnel bar, Proposed → Kept → Merged, with counts; under it, the dismissed proposals with their reasons, muted, at most three, then Show All.
5. **Memory** (only when it has memories): its count and the three newest, then Show All opening the Memory page.
6. **Runs**: a section header "Runs" with its count. One row per run: outcome icon, relative time ("2h ago", full date on hover), what triggered it (an issue or PR as a pill when there is one), the report's first line as the outcome ("3 proposals", "Skipped: no new issues"), duration and cost trailing. A running row shows Cancel inline; Delete lives in the row's context menu.

## States

Status: confirmed by @douwe in conversation

### Overview

| State     | What shows                                                                                                                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading   | Header from the list's copy of it, a spinner where the runs go.                                                                                                                                          |
| Never run | Header, status line, then a first-run card: what the first run will do (the sentence again, in the future tense), Run Now as the primary button, and "or wait for <trigger>". No strip, no Runs section. |
| Has runs  | Header, status line, strip, track record and memory when they have something, Runs.                                                                                                                      |
| Not found | Empty state "Automation not found" with Back to Teammates.                                                                                                                                               |

### A settings page

| State                                              | What shows                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| Unchanged                                          | No Save button.                                                      |
| Changed                                            | Save Changes in the toolbar; the page's row in the list shows a dot. |
| Invalid (empty name or playbook, no valid trigger) | Save Changes disabled; the page's row shows the warning icon.        |

## Rules

Status: confirmed by @douwe in conversation

- [Mac] [iPad] [Windows/Linux] [Web] Given an automation, when its detail shows, then the page list and the page sit on the window canvas, and no grouped-form background shows. story `automations/detail`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an automation, when its Overview shows, then its name, status and trigger each show once on the page, in the header and status line, with no rows repeating them. story `automations/detail`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an automation that has never run, when its Overview shows, then the first-run card shows with Run Now. story `automations/detail/never-run`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run, when its row shows, then Delete is only in its context menu. story `automations/run-history-row`
- [Mac] [iPad] [Windows/Linux] [Web] Given no unsaved changes, when any page shows, then the toolbar has no Save button. story `automations/instructions`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an old link to a settings section (`general`, `trigger`, `playbook`, `projects`, `sources`, `autonomy`, `model`, `reporting`, `start`), when it opens, then the page now holding that section opens. test `ArgusRouteTests.swift#oldAutomationSectionsOpenThePageHoldingThem`, test `ArgusRouteTest.kt#oldAutomationSegmentsOpenThePageHoldingThem`, test `route.test.ts#reads an automation's settings page`

## Interactions

Status: confirmed by @douwe in conversation

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the header sentence, when the user clicks a linked part, then its settings page opens. test `AutomationOverviewModelTests.swift#sentenceLinksEachSettingToItsPage`
- [Mac] [iPad] [Windows/Linux] [Web] Given the run strip, when the user hovers a bar, then a tooltip shows its time, outcome, duration and cost; clicking opens the run. no coverage: hover isn't rendered by the gallery
- [iPhone] [Android] Given the run strip, when the user taps a bar, then the run opens. no coverage: taps aren't rendered by the gallery
- [Mac] [iPad] [Windows/Linux] [Web] Given a settings page with changes, when the user presses ⌘S (Ctrl+S), then every page's changes save. no coverage: keyboard steps aren't tested yet

## Platform notes

Status: confirmed by @douwe in conversation

- **Windows/Linux:** follows the Mac's page list, not Android's push stack, though it shares Android's screens today.
- **iPhone, Android:** no page list beside the page. The Overview is the screen; its settings pages are rows under a Settings section at the bottom of the Overview, each opening its page. The toolbar keeps the enable switch and Run Now; the rest go in More.

## Conformance

Status: confirmed by @douwe in conversation

| Platform      | Status     | Notes                                                                                                                                   |
| ------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Mac           | Leads      | Show All under the track record opens the Inbox filtered to the automation: the Mac has no dismissed-only list.                         |
| iPhone        | Leads      | Scheduled shows no next five runs: that list is hover-only.                                                                             |
| iPad          | Matches    | No split for this screen yet, so it follows the iPhone, on the canvas.                                                                  |
| Windows/Linux | Unverified | Built to the spec with its own page-list layout, not Android's phone stack; nobody has looked at it running yet.                        |
| Android       | Unverified | Built to the spec, not yet looked at running. Show All under the track record expands the list in place: no dismissed-proposals screen. |
| Web           | Drift      | Behaviour has no Reporting group: the web has never had Slack reporting.                                                                |

## Open questions

- Teammate settings (`/teammates/:id/…`) use the same page-list layout: should they get the same treatment in this change? Owner: @douwe

## Implementations

- Mac: `clients/apple/ArgusDesktop/Automations/AutomationScreen.swift`, `clients/apple/ArgusDesktop/Automations/AutomationOverviewPage.swift`
- iPhone/iPad: `clients/apple/ArgusRemote/Screens/AutomationView.swift`, `clients/apple/ArgusRemote/Screens/AutomationSectionView.swift`
- Windows/Linux and Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/automations/AutomationScreen.kt`, `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/automations/AutomationOverview.kt`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/automations/AutomationDetailView.kt`
- Web: `clients/argus-web/src/ui/automations/AutomationScreen.tsx`, `packages/peacock/src/components/AutomationDetailView/AutomationDetailView.tsx`
