/** The `delete_paths` button end to end: preview, refuse, delete, resolve. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createProposal, getProposal, resetProposalCache } =
  await import("./manager");
const { performProposalCleanup, previewProposalCleanup } =
  await import("./cleanup");

const OLD = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);

let root: string;
let home: string;
let previousHome: string | undefined;

function file(rel: string, bytes: number): void {
  const abs = path.join(home, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.alloc(bytes, 1));
}

function ageAll(dir: string): void {
  for (const name of fs.readdirSync(dir)) {
    const child = path.join(dir, name);
    if (fs.lstatSync(child).isDirectory()) {
      ageAll(child);
    }
    fs.utimesSync(child, OLD, OLD);
  }
}

function propose(paths: string[]) {
  return createProposal({
    run_id: "r1",
    automation_id: "janitor",
    title: "Delete stale build output (~35.7 GB)",
    summary: "Build folders nobody has built in weeks.",
    confidence: 0.9,
    rationale: "Untouched for 30 days.",
    recommended_action: "review",
    cta: { kind: "delete_paths", label: "Delete build output", paths },
  });
}

describe("delete_paths proposals", () => {
  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "delpaths-")));
    home = path.join(root, "home");
    fs.mkdirSync(home);
    vi.spyOn(os, "homedir").mockReturnValue(home);
    previousHome = process.env.ARGUS_HOME;
    process.env.ARGUS_HOME = path.join(root, "argus");
    resetProposalCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(root, { force: true, recursive: true });
  });

  it("keeps the run's paths on the CTA, and drops a CTA with none", () => {
    expect(propose(["~/Work/a/build", " ~/Work/a/build "]).cta).toMatchObject({
      kind: "delete_paths",
      paths: ["~/Work/a/build"],
    });
    expect(propose([]).cta).toBeNull();
  });

  it("previews fresh sizes, deletes on confirm and resolves with what was freed", async () => {
    file("Work/a/build/out.bin", 64 * 1024);
    file("Work/b/dist/out.bin", 32 * 1024);
    ageAll(home);
    const proposal = propose([
      "~/Work/a/build",
      `${home}/Work/b/dist`,
      "~/Work/c/gone",
    ]);

    const preview = await previewProposalCleanup(proposal.id);
    expect(preview.refusals).toEqual([]);
    expect(preview.entries.map((e) => e.path)).toEqual([
      "~/Work/a/build",
      `${home}/Work/b/dist`,
      "~/Work/c/gone",
    ]);
    expect(preview.entries[2].bytes).toBeNull();
    expect(preview.total_bytes).toBeGreaterThanOrEqual(96 * 1024);

    const done = await performProposalCleanup(proposal.id);

    expect(done.status).toBe("accepted");
    expect(done.cleanup_result).toEqual({
      freed_bytes: preview.total_bytes,
      deleted: ["~/Work/a/build", `${home}/Work/b/dist`],
      missing: ["~/Work/c/gone"],
      failed: [],
    });
    expect(fs.existsSync(path.join(home, "Work/a/build"))).toBe(false);
    expect(fs.existsSync(path.join(home, "Work/a"))).toBe(true);
    expect(getProposal(proposal.id)?.cleanup_result?.deleted).toHaveLength(2);
  });

  it("deletes nothing and stays pending when any path is refused", async () => {
    file("Work/a/build/out.bin", 1024);
    file(".ssh/id_rsa", 10);
    ageAll(home);
    const proposal = propose(["~/Work/a/build", "~/.ssh/id_rsa"]);

    const preview = await previewProposalCleanup(proposal.id);
    expect(preview.refusals).toEqual([
      { path: "~/.ssh/id_rsa", reason: "is under ~/.ssh" },
    ]);
    await expect(performProposalCleanup(proposal.id)).rejects.toMatch(
      /Nothing was deleted\. ~\/\.ssh\/id_rsa is under ~\/\.ssh/,
    );

    expect(fs.existsSync(path.join(home, "Work/a/build/out.bin"))).toBe(true);
    expect(getProposal(proposal.id)?.status).toBe("pending");
  });

  it("re-checks at confirm time, not just at preview", async () => {
    file("Work/a/build/out.bin", 1024);
    ageAll(home);
    const proposal = propose(["~/Work/a/build"]);
    expect((await previewProposalCleanup(proposal.id)).refusals).toEqual([]);

    file("Work/a/build/new.bin", 10);

    await expect(performProposalCleanup(proposal.id)).rejects.toMatch(
      /may still be in use/,
    );
    expect(fs.existsSync(path.join(home, "Work/a/build"))).toBe(true);
  });
});
