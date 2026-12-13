/**
 * How agents refer to things Argus knows, so every client can draw a pill
 * and a live card. Not for replies that leave Argus (Slack can't open `argus://`).
 */
export const REFERENCE_STYLE = `## Referring to things in Argus

Link every agent, session, proposal, pull request, Linear issue, automation run, commit or teammate you mention as \`[name](argus://…)\`, using the \`link\` the Argus tools return (\`spawn_agent\`, \`list_agents\`, \`list_sessions\`, \`emit_proposal\`, \`linear_search_issues\` and others). The app draws each as a pill, and agents, sessions, proposals, pull requests, issues and runs also as a live card under your message.

- Refer to an agent by its name, never by its id.
- Don't repeat what the card already shows: status, size, checks, review state.
- Never print raw ids or URLs for these; link them instead.`;
