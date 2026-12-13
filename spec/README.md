# Specs

Living documents describing how Argus's features look and behave, state by state, on every platform. They are the source of truth for UX: when two platforms disagree, the spec decides, and when the spec is silent, the leading platforms decide and the spec gets written.

## Leading platforms

**Argus for Mac** (desktop) and **the iPhone app** (phone) lead the UX. Every other platform follows them:

| Platform                | Follows                                        |
| ----------------------- | ---------------------------------------------- |
| Argus for Windows/Linux | Mac                                            |
| iPad                    | Mac where it shows a sidebar, iPhone elsewhere |
| Android                 | iPhone                                         |
| Web client              | Mac                                            |

A spec describes the leading platform's behaviour. A follower may differ only where the spec says so (a platform note), never by accident.

## Levels

- **Components** (`components/`) — one reusable piece: a row, a header, a badge. What it shows for each state of its data.
- **Composites** (`composites/`) — higher-order pieces built from components: a sidebar, a list, a screen. Which components they place, in what order, and how the arrangement changes with state.

A composite refers to its components instead of restating them, and specs link to each other freely (`[Session row](../components/session-row.md)`).

## Writing a spec

Use [`_template.md`](_template.md). Keep it about what the user sees and does, not how it's built: no type names, file paths only in the Implementations table.

- **States** are the heart of a spec: a table of each state the data can be in and exactly what shows. If a state is missing, platforms will each invent one.
- **Rules** are the invariants that must hold in every state ("a session that needs you also stays in its project").
- **Platform notes** list the deliberate differences, each with its reason.
- **Conformance** says, per platform, whether it matches today. Known drift is written down here, not hidden; fixing it flips the row.

## Workflow

1. **Spec first.** Before building a feature or changing a specced one's UX, write or update its spec: anatomy, every state, rules, interactions.
2. **Confirm with the engineer.** Show them the spec (or the diff to it) and get a yes on the UX before writing code. Questions about the UX are settled in the spec, not in the implementation.
3. **Build to the spec**, on the leading platforms first and then the followers, in the same change.
4. **Ship the spec with the code.** The commit that changes the UX carries the spec change; its Conformance table says which platforms match.

## Backfilling

Most of the app predates these specs. Close that gap continuously:

- Touching a feature or component without a spec → write one for it in the same change, describing what the leading platforms do today.
- Touching one with a spec → check it still matches, and fix the spec or the code where it doesn't.
- Drift found anywhere goes into the Conformance table immediately, even before it's fixed.
- A follower platform implementing a feature starts from its spec, not from reading the Mac's or iPhone's code; no spec yet → write it first (backfill), then build.

## Index

### Composites

- [Sidebar](composites/sidebar.md) — the desktop's left panel: navigation, Needs you, projects and their sessions, scratch pads
- [Session triage](composites/session-triage.md) — how a list of sessions splits into needs you, active and folded

### Components

- [Session row](components/session-row.md) — one session in any list
