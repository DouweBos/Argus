import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: () => {} }));

const { walkSize } = await import("./scan");

describe("walkSize", () => {
  it("adds up file sizes without following links", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "walk-"));
    fs.mkdirSync(path.join(dir, "a"));
    fs.writeFileSync(path.join(dir, "a", "x"), "12345");
    fs.writeFileSync(path.join(dir, "y"), "123");
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "walk-out-"));
    fs.writeFileSync(path.join(outside, "big"), "x".repeat(1000));
    fs.symlinkSync(outside, path.join(dir, "link"));
    const linkSize = fs.lstatSync(path.join(dir, "link")).size;

    await expect(walkSize([dir, path.join(dir, "missing")])).resolves.toBe(
      8 + linkSize,
    );
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });
});
