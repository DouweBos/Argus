/**
 * `argus://` links to the things tools create, for agents to paste into chat
 * as `[name](link)`; every client draws one as a pill that opens its screen.
 */

const seg = encodeURIComponent;

export const argusLink = {
  session: (sessionId: string) => `argus://sessions/${seg(sessionId)}/agents`,
  agent: (sessionId: string, agentId: string) =>
    `argus://sessions/${seg(sessionId)}/agents/${seg(agentId)}`,
  automation: (automationId: string) =>
    `argus://automations/${seg(automationId)}`,
  run: (automationId: string, runId: string) =>
    `argus://automations/${seg(automationId)}/runs/${seg(runId)}`,
  blueprint: (blueprintId: string) => `argus://blueprints/${seg(blueprintId)}`,
  teammate: (teammateId: string) => `argus://teammates/${seg(teammateId)}`,
  widget: (widgetId: string) => `argus://widgets/${seg(widgetId)}`,
  proposal: (proposalId: string) =>
    `argus://inbox/proposals/${seg(proposalId)}`,
  /** `repoPath` is `owner/repo`, or a GitLab project's full group path. */
  pullRequest: (repoPath: string, n: number) =>
    `argus://pull-requests/${repoPath.split("/").map(seg).join("/")}/${n}`,
  /** A GitHub Actions run; `repoPath` is `owner/repo`. */
  ciRun: (repoPath: string, runId: number) =>
    `argus://actions/${repoPath.split("/").map(seg).join("/")}/runs/${runId}`,
  issue: (identifier: string) => `argus://issues/${seg(identifier)}`,
  commit: (sessionId: string, sha: string) =>
    `argus://sessions/${seg(sessionId)}/git/history?commit=${seg(sha)}`,
  branch: (sessionId: string, name: string) =>
    `argus://sessions/${seg(sessionId)}/git/branches/${seg(name)}`,
  device: (platform: string, key: string) =>
    `argus://devices/${seg(platform)}/${seg(key)}`,
};
