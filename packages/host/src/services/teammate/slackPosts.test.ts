import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlackApiError } from "../slack/api";
import { fakeSlack } from "../slack/slack.testkit";

vi.mock("../agent/agentService", () => ({
  startAgent: vi.fn(async (sessionId: string, ...rest: unknown[]) => ({
    agent_id: rest[7] as string,
    session_id: sessionId,
    status: "idle",
    parent_agent_id: null,
    created_at: 0,
    model: null,
  })),
  stopAgent: vi.fn(),
}));
vi.mock("../llm/registry", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRunnerById: () => ({ latestTranscriptRef: async () => null }),
}));
vi.mock("../mcp/projects", () => ({ ensureRepoRegistered: vi.fn() }));

const { createTeammate } = await import("./manager");
const { resetTeammateCache } = await import("./registry");
const { listThreads, openThread, resetThreadCache } = await import("./threads");
const { deleteSlackPost, editSlackPost, recordSlackPost, setSlackPostApi } =
  await import("./slackPosts");
const { appState } = await import("../../state");

let home: string;
let previousHome: string | undefined;

async function slackThread(slack: ReturnType<typeof fakeSlack>) {
  setSlackPostApi(async (teamId) => (teamId === "T1" ? slack.deps.api : null));
  const teammate = createTeammate({ name: "Fixer" });
  const opened = await openThread(teammate.id, {
    fresh: true,
    surface: "slack",
  });
  recordSlackPost(opened.thread.id, {
    team_id: "T1",
    channel: "C1",
    ts: "9.1",
    text: "A flaky test.",
  });

  return { teammateId: teammate.id, threadId: opened.thread.id };
}

describe("a teammate's Slack replies", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-posts-"));
    process.env.ARGUS_HOME = home;
    resetTeammateCache();
    resetThreadCache();
    appState.agents.clear();
    appState.sessions.clear();
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("lists what was posted, without where it went", async () => {
    const slack = fakeSlack(vi.fn);
    const { teammateId } = await slackThread(slack);

    expect(listThreads(teammateId)[0].slack_posts).toEqual([
      {
        ts: "9.1",
        text: "A flaky test.",
        at: expect.any(Number),
        edited_at: null,
      },
    ]);
  });

  it("edits the message in Slack under the teammate's name, then here", async () => {
    const slack = fakeSlack(vi.fn);
    const { teammateId, threadId } = await slackThread(slack);

    await editSlackPost(threadId, "9.1", "  A flaky test, now fixed. ");

    expect(slack.updates()).toEqual([
      expect.objectContaining({
        channel: "C1",
        ts: "9.1",
        text: "*Fixer:* A flaky test, now fixed.",
      }),
    ]);
    const [post] = listThreads(teammateId)[0].slack_posts!;
    expect(post.text).toBe("A flaky test, now fixed.");
    expect(post.edited_at).not.toBeNull();
  });

  it("keeps the reply's links and buttons when its words change", async () => {
    const slack = fakeSlack(vi.fn);
    const { threadId } = await slackThread(slack);
    const links = { type: "context", elements: [] };
    recordSlackPost(threadId, {
      team_id: "T1",
      channel: "C1",
      ts: "9.2",
      text: "Old words.",
      blocks: [
        {
          type: "section",
          text: { type: "mrkdwn", text: "*Fixer:* Old words." },
        },
        links,
      ],
    });

    await editSlackPost(threadId, "9.2", "New words.");

    expect(slack.updates()[0]).toMatchObject({
      text: "*Fixer:* New words.",
      blocks: [
        {
          type: "section",
          text: { type: "mrkdwn", text: "*Fixer:* New words." },
        },
        links,
      ],
    });
  });

  it("deletes the message in Slack, then here", async () => {
    const slack = fakeSlack(vi.fn);
    const { teammateId, threadId } = await slackThread(slack);

    await deleteSlackPost(threadId, "9.1");

    expect(slack.deletes()).toEqual([
      expect.objectContaining({ channel: "C1", ts: "9.1" }),
    ]);
    expect(listThreads(teammateId)[0].slack_posts).toEqual([]);
  });

  it("leaves both copies alone when Slack refuses", async () => {
    const slack = fakeSlack(vi.fn);
    const { teammateId, threadId } = await slackThread(slack);
    vi.spyOn(slack.deps.api, "updateMessage").mockImplementation(async () => {
      throw new SlackApiError("chat.update", "cant_update_message");
    });
    vi.spyOn(slack.deps.api, "deleteMessage").mockImplementation(async () => {
      throw new SlackApiError("chat.delete", "missing_scope");
    });

    await expect(editSlackPost(threadId, "9.1", "changed")).rejects.toBe(
      "Slack won't let the bot edit that message any more.",
    );
    await expect(deleteSlackPost(threadId, "9.1")).rejects.toBe(
      "The Slack app is missing the permission to delete messages.",
    );
    expect(listThreads(teammateId)[0].slack_posts).toEqual([
      expect.objectContaining({ text: "A flaky test.", edited_at: null }),
    ]);
  });

  it("refuses an empty edit and a workspace that isn't connected", async () => {
    const slack = fakeSlack(vi.fn);
    const { threadId } = await slackThread(slack);

    await expect(editSlackPost(threadId, "9.1", "  ")).rejects.toContain(
      "can't be empty",
    );
    setSlackPostApi(async () => null);
    await expect(deleteSlackPost(threadId, "9.1")).rejects.toContain(
      "isn't connected",
    );
    expect(slack.calls).toEqual([]);
  });
});
