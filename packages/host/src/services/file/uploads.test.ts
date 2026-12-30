/**
 * Staging for chunked uploads: a client-supplied name can only become a leaf
 * inside this session's staging directory.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../state", () => ({
  appState: { sessions: new Map<string, { path: string }>() },
}));

const { appState } = await import("../../state");
const { prepareAttachmentDestination, safeName } = await import("./uploads");

let home: string;

describe("prepareAttachmentDestination", () => {
  beforeEach(async () => {
    home = await fs.promises.mkdtemp(path.join(os.tmpdir(), "argus-home-"));
    vi.stubEnv("ARGUS_HOME", home);
    appState.sessions.set("s1", { path: "/w" } as never);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    appState.sessions.clear();
    await fs.promises.rm(home, { recursive: true, force: true });
  });

  it("refuses an unknown session", async () => {
    await expect(prepareAttachmentDestination("nope", "a.txt")).rejects.toMatch(
      /Session not found/,
    );
  });

  it("strips directories from a client-supplied name", async () => {
    const { finalPath } = await prepareAttachmentDestination(
      "s1",
      "../../etc/passwd",
    );
    expect(path.basename(finalPath)).toBe("passwd");
    expect(finalPath.startsWith(path.join(home, "uploads", "s1"))).toBe(true);
  });

  it("names a dotfile and an empty name safely", () => {
    expect(safeName("..hidden")).toBe("hidden");
    expect(safeName("  ")).toBe("attachment");
  });
});
