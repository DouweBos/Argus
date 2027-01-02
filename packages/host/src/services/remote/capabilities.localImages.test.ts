import type { GatewayContext } from "./capabilities";
import type { Session } from "../session/models";
import type { AgentConversation } from "@argus/conversation/types";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const base = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "argus-local-img-")),
);
const repo = path.join(base, "repo");
const worktree = path.join(base, "worktrees", "slot-01");
const linkedRepo = path.join(base, "linked");
const linkedWorktree = path.join(base, "worktrees", "linked-01");
const scratch = path.join(base, "tmp");
const outside = path.join(base, "elsewhere");
for (const dir of [
  repo,
  worktree,
  linkedRepo,
  linkedWorktree,
  scratch,
  outside,
]) {
  fs.mkdirSync(dir, { recursive: true });
}

vi.mock("../../state", () => ({
  appState: {
    agents: new Map(),
    agentPendingPermissions: new Map(),
    sessions: new Map(),
  },
}));
vi.mock("../agent/agentTmp", () => ({
  agentTmpDir: (id: string) => path.join(scratch, id),
}));
const capture = vi.fn();
vi.mock("../telemetry/telemetry", () => ({ capture }));

const { appState } = await import("../../state");
const { dispatch } = await import("./capabilities");
const { resetLive, seedLive } = await import("@argus/conversation/live");
const { LOCAL_IMAGE_MAX_BYTES } = await import("../agent/localImages");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const GIF = Buffer.from("GIF89a");
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
]);

function write(file: string, head: Buffer, size = 64): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const buf = Buffer.alloc(Math.max(size, head.length));
  head.copy(buf);
  fs.writeFileSync(file, buf);

  return file;
}

function ctxFor(scoped = false): GatewayContext {
  return {
    device: {
      device_id: "dev-1",
      label: "Phone",
      dev_static_pub: "",
      capabilities: ["monitor"],
      created_at: 0,
      last_seen: null,
    },
    connectionId: "c1",
    outstandingPermissions: new Set(),
    ...(scoped ? { scope: { agent_ids: ["a1"], device_keys: [] } } : {}),
  };
}

function said(text: string): AgentConversation {
  return {
    messages: [
      {
        id: "m0",
        role: "assistant",
        textBlocks: [text],
        timestamp: 0,
        toolCalls: [],
      },
    ],
  } as AgentConversation;
}

const get = (p: Record<string, unknown>, scoped = false) =>
  dispatch("agents.local_image", { agent_id: "a1", ...p }, ctxFor(scoped));

/** The refusal the host counted, after checking the call was refused. */
const refusalOf = async (p: Record<string, unknown>) => {
  const served = await get(p).then(
    () => true,
    () => false,
  );

  return served ? "served" : capture.mock.lastCall;
};

const refused = (reason: string) => [
  "local_image_refused",
  { reason, via: "remote" },
];

describe("agents.local_image", () => {
  beforeEach(() => {
    capture.mockClear();
    resetLive();
    appState.sessions.clear();
    appState.agents.clear();
    appState.sessions.set("s1", {
      id: "s1",
      path: worktree,
      repo_root: repo,
      linked_repos: [
        {
          session_id: "s2",
          repo_root: linkedRepo,
          worktree_path: linkedWorktree,
          branch: "b",
        },
      ],
    } as Session);
    appState.agents.set("a1", { sessionId: "s1" } as never);
  });

  afterAll(() => {
    fs.rmSync(base, { force: true, recursive: true });
  });

  it("serves a PNG, JPEG, GIF and WebP from each allowed root", async () => {
    const files = [
      write(path.join(worktree, "shot.png"), PNG),
      write(path.join(repo, "docs", "a.jpg"), JPEG),
      write(path.join(linkedWorktree, "b.gif"), GIF),
      write(path.join(linkedRepo, "c.webp"), WEBP),
      write(path.join(scratch, "a1", "d.jpeg"), JPEG),
    ];
    const types = [
      "image/png",
      "image/jpeg",
      "image/gif",
      "image/webp",
      "image/jpeg",
    ];
    for (const [i, file] of files.entries()) {
      const chunk = (await get({ path: file })) as Record<string, unknown>;
      expect(chunk).toMatchObject({
        media_type: types[i],
        bytes: 64,
        offset: 0,
      });
      expect(Buffer.from(chunk.data as string, "base64")).toEqual(
        fs.readFileSync(file),
      );
    }
    expect(capture).toHaveBeenCalledWith("local_image_served", {
      via: "remote",
    });
  });

  it("serves a session's images by session id", async () => {
    const file = write(path.join(worktree, "s.png"), PNG);
    await expect(
      dispatch(
        "agents.local_image",
        { session_id: "s1", path: file },
        ctxFor(),
      ),
    ).resolves.toMatchObject({ media_type: "image/png" });
  });

  it("refuses a file outside every root, and another agent's scratchpad", async () => {
    await expect(
      refusalOf({ path: write(path.join(outside, "x.png"), PNG) }),
    ).resolves.toEqual(refused("outside_roots"));
    await expect(
      refusalOf({ path: write(path.join(scratch, "a2", "x.png"), PNG) }),
    ).resolves.toEqual(refused("outside_roots"));
  });

  it("refuses `..` and symlink escapes", async () => {
    const secret = write(path.join(outside, "secret.png"), PNG);
    await expect(
      refusalOf({
        path: path.join(worktree, "..", "..", "elsewhere", "secret.png"),
      }),
    ).resolves.toEqual(refused("outside_roots"));
    const link = path.join(worktree, "link.png");
    fs.symlinkSync(secret, link);
    await expect(refusalOf({ path: link })).resolves.toEqual(
      refused("outside_roots"),
    );
    const dirLink = path.join(worktree, "out");
    fs.symlinkSync(outside, dirLink);
    await expect(
      refusalOf({ path: path.join(dirLink, "secret.png") }),
    ).resolves.toEqual(refused("outside_roots"));
  });

  it("refuses a non-image named like one, and an image without an image extension", async () => {
    await expect(
      refusalOf({
        path: write(path.join(worktree, "fake.png"), Buffer.from("hello")),
      }),
    ).resolves.toEqual(refused("not_image"));
    await expect(
      refusalOf({ path: write(path.join(worktree, "real.txt"), PNG) }),
    ).resolves.toEqual(refused("not_image"));
  });

  it("refuses a file over 20 MB", async () => {
    const big = write(
      path.join(worktree, "big.png"),
      PNG,
      LOCAL_IMAGE_MAX_BYTES + 1,
    );
    await expect(refusalOf({ path: big })).resolves.toEqual(
      refused("too_large"),
    );
  });

  it("refuses a missing file and a relative path", async () => {
    await expect(
      refusalOf({ path: path.join(worktree, "gone.png") }),
    ).resolves.toEqual(refused("missing"));
    await expect(refusalOf({ path: "shot.png" })).resolves.toEqual(
      refused("not_absolute"),
    );
  });

  it("answers unchanged for the version the app has, and the new file once it changes", async () => {
    const file = write(path.join(worktree, "v.png"), PNG);
    const first = (await get({ path: file })) as { version: string };
    capture.mockClear();
    await expect(
      get({ path: file, version: first.version }),
    ).resolves.toMatchObject({ unchanged: true, data: "" });
    expect(capture).not.toHaveBeenCalled();
    write(file, PNG, 96);
    await expect(
      get({ path: file, version: first.version }),
    ).resolves.toMatchObject({ bytes: 96, offset: 0 });
  });

  it("gives a huddle guest only paths its agent's chat shows", async () => {
    const shown = write(path.join(worktree, "shown.png"), PNG);
    const hidden = write(path.join(worktree, "hidden.png"), PNG);
    seedLive("a1", said(`Here it is:\n\n![shot](${shown})`));
    await expect(get({ path: shown }, true)).resolves.toMatchObject({
      media_type: "image/png",
    });
    await expect(get({ path: hidden }, true)).rejects.toThrow("not_shown");
    await expect(
      dispatch(
        "agents.local_image",
        { session_id: "s1", path: shown },
        ctxFor(true),
      ),
    ).rejects.toThrow();
  });
});
