import { describe, expect, it } from "vitest";
import {
  LOCAL_HOST_ID,
  parseRoute,
  routePattern,
  routeToPath,
  withHostParam,
} from "./route";

// Paths shared with ArgusCore's ArgusRouteTests, where both codecs agree.
describe("parseRoute", () => {
  it.each([
    ["/", "home"],
    ["/agents", "agents"],
    ["/assistant", "assistant"],
    ["/runtimes", "runtimes"],
    ["/devices", "devices"],
    ["/inbox", "inbox"],
    ["/notifications", "notifications"],
    ["/sessions/archived", "archived-sessions"],
    ["/pull-requests", "pull-requests"],
    ["/automations", "automations"],
    ["/nowhere", "home"],
  ])("reads %s as %s", (path, view) => {
    expect(parseRoute(path).view).toBe(view);
  });

  it("reads a session's agents, optionally focused on one", () => {
    expect(parseRoute("/sessions/s1/agents")).toMatchObject({
      view: "session",
      sessionId: "s1",
      panel: "agents",
      agentId: null,
    });
    expect(parseRoute("/sessions/s1/agents/a1")).toMatchObject({
      sessionId: "s1",
      panel: "agents",
      agentId: "a1",
    });
  });

  it("only reads an agent off the agents panel", () => {
    expect(parseRoute("/sessions/s1/git/working").agentId).toBeNull();
  });

  it("reads git sub-views and ref names", () => {
    expect(parseRoute("/sessions/s1/git/branch")).toMatchObject({
      panel: "git",
      gitView: "branch",
    });
    expect(parseRoute("/sessions/s1/git/branches/feature%2Ffoo")).toMatchObject(
      { gitView: "branches", gitRefName: "feature/foo" },
    );
  });

  it("reads and builds a check's run on the Checks tab", () => {
    const path = "/pull-requests/o/r/12?tab=checks&run=91&job=7";

    expect(parseRoute(path).pr).toEqual({
      owner: "o",
      repo: "r",
      number: 12,
      tab: "checks",
      run: 91,
      job: 7,
    });
    expect(
      routeToPath({ view: "pull-request-detail", pr: parseRoute(path).pr }),
    ).toBe(path);
    expect(
      parseRoute("/pull-requests/o/r/12?tab=files&run=91").pr?.run,
    ).toBeUndefined();
    expect(
      parseRoute("/pull-requests/o/r/12?tab=checks&job=7").pr?.job,
    ).toBeUndefined();
  });

  it("reads and builds a pull request's tab", () => {
    expect(parseRoute("/pull-requests/o/r/12?tab=checks").pr).toEqual({
      owner: "o",
      repo: "r",
      number: 12,
      tab: "checks",
    });
    expect(
      parseRoute("/pull-requests/o/r/12?tab=bogus").pr?.tab,
    ).toBeUndefined();
    expect(
      parseRoute("/pull-requests/o/r/12/guide?tab=files").pr?.tab,
    ).toBeUndefined();
    for (const tab of ["checks", "commits", "files"] as const) {
      expect(
        routeToPath({
          view: "pull-request-detail",
          pr: { owner: "o", repo: "r", number: 12, tab },
        }),
      ).toBe(`/pull-requests/o/r/12?tab=${tab}`);
    }
    expect(
      routeToPath({
        view: "pull-request-detail",
        pr: { owner: "o", repo: "r", number: 12, tab: "checks" },
        hostId: "h2",
      }),
    ).toBe("/pull-requests/o/r/12?tab=checks&host=h2");
    expect(routePattern("/pull-requests/o/r/12?tab=checks")).toBe(
      "/pull-requests/:owner/:repo/:number",
    );
  });

  it("reads devices, proposals, PRs and automation runs", () => {
    expect(parseRoute("/inbox/proposals/p1").proposalId).toBe("p1");
    expect(parseRoute("/pull-requests/houwert/argus/42").pr).toEqual({
      owner: "houwert",
      repo: "argus",
      number: 42,
    });
    expect(parseRoute("/pull-requests/g/sub/proj/7/guide").pr).toEqual({
      owner: "g/sub",
      repo: "proj",
      number: 7,
      guide: true,
    });
    expect(routeToPath(parseRoute("/pull-requests/g/sub/proj/7/guide"))).toBe(
      "/pull-requests/g/sub/proj/7/guide",
    );
    expect(routePattern("/pull-requests/o/r/1/guide")).toBe(
      "/pull-requests/:owner/:repo/:number/guide",
    );
    expect(parseRoute("/automations/a1/runs/r1")).toMatchObject({
      automationId: "a1",
      automationRunId: "r1",
    });
    expect(parseRoute("/automations/quick/runs/r1")).toMatchObject({
      automationQuick: true,
      automationRunId: "r1",
    });
    expect(parseRoute("/automations/upcoming")).toMatchObject({
      automationUpcoming: true,
      automationId: null,
    });
  });

  it("reads an automation's settings page", () => {
    expect(parseRoute("/automations/a1")).toMatchObject({
      automationId: "a1",
      automationSection: null,
    });
    expect(parseRoute("/automations/a1/schedule")).toMatchObject({
      automationId: "a1",
      automationSection: "schedule",
      automationRunId: null,
    });
    expect(parseRoute("/automations/a1/nope").automationSection).toBeNull();
    expect(
      parseRoute("/automations/a1/constructor").automationSection,
    ).toBeNull();
    expect(routePattern("/automations/a1/memory")).toBe(
      "/automations/:automationId/:section",
    );
  });

  // The spec's old links: each opens the page that now holds it.
  it.each([
    ["general", "instructions"],
    ["playbook", "instructions"],
    ["trigger", "schedule"],
    ["start", "schedule"],
    ["projects", "scope"],
    ["sources", "scope"],
    ["autonomy", "behaviour"],
    ["model", "behaviour"],
    ["reporting", "behaviour"],
    ["memory", "memory"],
  ])("opens the old /%s link on %s", (segment, section) => {
    const route = parseRoute(`/automations/a1/${segment}`);
    expect(route.automationSection).toBe(section);
    expect(routeToPath(route)).toBe(`/automations/a1/${section}`);
  });

  it("reads the host from the query, defaulting to this machine", () => {
    expect(parseRoute("/agents").hostId).toBe(LOCAL_HOST_ID);
    expect(parseRoute("/agents?host=h1").hostId).toBe("h1");
    expect(parseRoute("/agents?host=").hostId).toBe(LOCAL_HOST_ID);
  });
});

describe("routeToPath", () => {
  it.each([
    "/",
    "/agents",
    "/assistant",
    "/devices",
    "/inbox/proposals/p1",
    "/sessions/s1/agents",
    "/sessions/s1/agents/a1",
    "/sessions/s1/git/working",
    "/sessions/s1/git/branches/feature%2Ffoo",
    "/automations/a1/runs/r1",
    "/automations/a1/instructions",
    "/automations/a1/behaviour",
    "/automations/upcoming",
    "/usage/cost?range=7d",
    "/usage/prices",
    "/usage/tokens/models/codex/gpt-5.1-codex?range=90d",
    "/usage/cost/models/claude-code/openrouter%2Fclaude",
    "/agents?host=h1",
    "/sessions/s1/agents/a1?host=h1",
  ])("round-trips %s", (path) => {
    expect(routeToPath(parseRoute(path))).toBe(path);
  });

  it("encodes an agent id as one segment", () => {
    expect(
      routeToPath({
        view: "session",
        sessionId: "s1",
        panel: "agents",
        agentId: "a/1",
      }),
    ).toBe("/sessions/s1/agents/a%2F1");
  });

  it("keeps this machine off the URL", () => {
    expect(withHostParam("/agents", LOCAL_HOST_ID)).toBe("/agents");
    expect(withHostParam("/usage/cost?range=7d", "h 1")).toBe(
      "/usage/cost?range=7d&host=h%201",
    );
  });
});

describe("usage routes", () => {
  it("reads a model's detail with its tab and range", () => {
    expect(
      parseRoute("/usage/cost/models/claude-code/claude-opus-4-5?range=7d"),
    ).toMatchObject({
      view: "usage",
      usageTab: "cost",
      usageRange: "7d",
      usageModel: { runner: "claude-code", model: "claude-opus-4-5" },
      usagePrices: false,
    });
    expect(
      parseRoute("/usage/cost/models/openai/a%2Fb").usageModel?.model,
    ).toBe("a/b");
  });

  it("has no model detail on Limits or without both segments", () => {
    expect(parseRoute("/usage/limits/models/x/y").usageModel).toBeNull();
    expect(parseRoute("/usage/cost/models/x").usageModel).toBeNull();
  });

  it("reads the price editor", () => {
    expect(parseRoute("/usage/prices")).toMatchObject({
      view: "usage",
      usagePrices: true,
      usageModel: null,
      usageRange: null,
    });
  });

  it("keeps model ids out of the pattern", () => {
    expect(routePattern("/usage/tokens/models/codex/gpt-5")).toBe(
      "/usage/tokens/models/:runner/:model",
    );
    expect(routePattern("/usage/prices")).toBe("/usage/prices");
  });
});

describe("routePattern", () => {
  it("never carries an id", () => {
    expect(routePattern("/sessions/s1/agents/a1")).toBe(
      "/sessions/:sessionId/agents",
    );
    expect(routePattern("/inbox/proposals/p1")).toBe(
      "/inbox/proposals/:proposalId",
    );
    expect(routePattern("/pull-requests/o/r/1")).toBe(
      "/pull-requests/:owner/:repo/:number",
    );
    expect(routePattern("/agents?host=h1")).toBe("/agents");
  });
});

describe("teammate routes", () => {
  it("reads the list, the gallery and a teammate's pages", () => {
    expect(parseRoute("/teammates")).toMatchObject({
      view: "teammates",
      teammateId: null,
      teammateGallery: false,
      teammatePage: null,
    });
    expect(parseRoute("/teammates/gallery")).toMatchObject({
      teammateGallery: true,
      teammateId: null,
    });
    expect(parseRoute("/teammates/t1")).toMatchObject({
      teammateId: "t1",
      teammatePage: "chat",
      teammateThreadId: null,
    });
    expect(parseRoute("/teammates/t1/threads/th1")).toMatchObject({
      teammatePage: "chat",
      teammateThreadId: "th1",
    });
    expect(parseRoute("/teammates/t1/threads/th1?message=m1")).toMatchObject({
      teammateThreadId: "th1",
      teammateMessageId: "m1",
    });
    expect(parseRoute("/teammates/t1?message=m1").teammateMessageId).toBeNull();
    expect(parseRoute("/teammates/t1/duties").teammatePage).toBe("duties");
    expect(parseRoute("/teammates/t1/nowhere").teammatePage).toBe("chat");
  });

  it.each([
    "/teammates",
    "/teammates/gallery",
    "/teammates/t1",
    "/teammates/t%2F1/threads/th1",
    "/teammates/t1/threads/th1?message=m%2F1",
    "/teammates/t1/profile",
    "/teammates/t1/duties",
    "/teammates/t1/memory",
  ])("round-trips %s", (path) => {
    expect(routeToPath(parseRoute(path))).toBe(path);
  });

  it("keeps ids out of the pattern", () => {
    expect(routePattern("/teammates/t1")).toBe("/teammates/:teammateId");
    expect(routePattern("/teammates/t1/threads/th1?message=m1")).toBe(
      "/teammates/:teammateId/threads/:threadId",
    );
    expect(routePattern("/teammates/t1/memory")).toBe(
      "/teammates/:teammateId/memory",
    );
    expect(routePattern("/teammates/gallery")).toBe("/teammates/gallery");
  });
});
