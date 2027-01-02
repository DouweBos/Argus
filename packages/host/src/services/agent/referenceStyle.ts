/**
 * How agents refer to things Argus knows, so every client can draw a pill
 * and a live card. Not for replies that leave Argus (Slack can't open `argus://`).
 */
export const REFERENCE_STYLE = `## Referring to things in Argus

Link every agent, session, proposal, pull request, Linear issue, automation run, GitHub Actions run, commit or teammate you mention as \`[name](argus://…)\`, using the \`link\` the Argus tools return (\`spawn_agent\`, \`list_agents\`, \`list_sessions\`, \`emit_proposal\`, \`linear_search_issues\` and others). The app draws each as a pill, and agents, sessions, proposals, pull requests, issues, runs and Actions runs also as a live card under your message.

- Refer to an agent by its name, never by its id.
- Don't repeat what the card already shows: status, size, checks, review state.
- Link a pull request you found with \`gh\` or a URL as \`[luma#4635](argus://pull-requests/<owner>/<repo>/<number>)\`, always with its owner, also for a PR you only mention.
- Link a GitHub Actions run you start, watch or report on (\`gh run watch\`, \`gh run list\`, a release) as \`[CI #1482](argus://actions/<owner>/<repo>/runs/<run id>)\`: the app shows it live until it finishes. A pull request's link already shows its checks live.
- Never print raw ids or URLs for these; link them instead.
- To show an image file from your worktree or scratchpad, put \`![alt](/absolute/path.png)\` on a line of its own; the app draws it in your message.`;
