import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gh = vi.hoisted(() => ({ ok: false, calls: [] as string[][] }));
const opened = vi.hoisted(() => [] as string[]);
const captured = vi.hoisted(() => [] as unknown[]);
const events = vi.hoisted(() => [] as unknown[]);

vi.mock("node:child_process", () => ({
  execFile: (
    _cmd: string,
    args: string[],
    _opts: unknown,
    cb: (err: Error | null, out?: { stdout: string }) => void,
  ) => {
    gh.calls.push(args);
    cb(gh.ok ? null : new Error("gh: not logged in"), { stdout: "" });
  },
}));
vi.mock("../../platform", () => ({
  hostPlatform: () => ({
    openExternal: async (url: string) => {
      opened.push(url);
    },
  }),
}));
vi.mock("../telemetry/telemetry", () => ({
  capture: (name: string, props: unknown) => captured.push({ name, props }),
}));
vi.mock("@argus/host/bus", () => ({
  emitHostEvent: (channel: string, payload: unknown) =>
    events.push({ channel, payload }),
}));

const { noteSuccessfulTurn, respondStarPrompt, starPromptState } =
  await import("./starPrompt");
const { saveAppSettings } = await import("../appSettings/store");

let home: string;

function turns(n: number): void {
  for (let i = 0; i < n; i++) {
    noteSuccessfulTurn();
  }
}

describe("star prompt", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "star-prompt-"));
    process.env.ARGUS_HOME = home;
    gh.ok = false;
    gh.calls.length = 0;
    opened.length = 0;
    captured.length = 0;
    events.length = 0;
  });

  afterEach(() => {
    delete process.env.ARGUS_HOME;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("is due after the fifth successful turn and says so once", () => {
    turns(4);
    expect(starPromptState().due).toBe(false);
    turns(1);
    expect(starPromptState().due).toBe(true);
    turns(3);
    expect(
      events.filter(
        (e) => (e as { channel: string }).channel !== "prefs:changed",
      ),
    ).toEqual([{ channel: "star-prompt:changed", payload: { due: true } }]);
  });

  it("asks again 20 turns after the first dismissal, never after the second", async () => {
    turns(5);
    await respondStarPrompt("dismiss", "ios", false);
    expect(starPromptState().due).toBe(false);
    turns(19);
    expect(starPromptState().due).toBe(false);
    turns(1);
    expect(starPromptState().due).toBe(true);
    await respondStarPrompt("dismiss", "mac", true);
    turns(100);
    expect(starPromptState().due).toBe(false);
  });

  it("stars with gh when it can", async () => {
    gh.ok = true;
    turns(5);
    const result = await respondStarPrompt("star", "android", false);
    expect(result.outcome).toBe("starred");
    expect(gh.calls[0]).toEqual([
      "api",
      "-X",
      "PUT",
      "/user/starred/DouweBos/Argus",
    ]);
    expect(starPromptState().due).toBe(false);
    expect(captured).toContainEqual({
      name: "star_prompt",
      props: { action: "starred", client: "android" },
    });
  });

  it("opens the repo on this computer only for its own app", async () => {
    turns(5);
    const phone = await respondStarPrompt("star", "ios", false);
    expect(phone).toMatchObject({ outcome: "opened_repo", opened: false });
    expect(opened).toEqual([]);

    saveAppSettings({ star_prompt_progress: undefined });
    turns(5);
    const mac = await respondStarPrompt("star", "mac", true);
    expect(mac).toMatchObject({ outcome: "opened_repo", opened: true });
    expect(opened).toEqual(["https://github.com/DouweBos/Argus"]);
  });

  it("captures shown once per round", async () => {
    turns(5);
    await respondStarPrompt("shown", "mac", true);
    await respondStarPrompt("shown", "ios", false);
    expect(captured).toEqual([
      { name: "star_prompt", props: { action: "shown", client: "mac" } },
    ]);
  });

  it("stays hidden while the setting is off", () => {
    saveAppSettings({ star_prompt: false });
    turns(10);
    expect(starPromptState().due).toBe(false);
  });
});
