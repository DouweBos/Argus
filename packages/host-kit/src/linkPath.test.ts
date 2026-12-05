import fs from "node:fs";
import type * as NodeFs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linkPath } from "./linkPath";

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof NodeFs>();

  return { ...actual, default: { ...actual } };
});

describe("linkPath", () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "link-"));
    fs.mkdirSync(path.join(dir, "d"));
    fs.writeFileSync(path.join(dir, "f"), "x");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("symlinks", () => {
    linkPath(path.join(dir, "f"), path.join(dir, "l"), "darwin");
    expect(fs.lstatSync(path.join(dir, "l")).isSymbolicLink()).toBe(true);
  });

  it("falls back to a junction or a copy when Windows refuses symlinks", () => {
    const real = fs.symlinkSync;
    const symlink = vi
      .spyOn(fs, "symlinkSync")
      .mockImplementation((target, at, type) => {
        if (type !== "junction") {
          throw Object.assign(new Error("EPERM"), { code: "EPERM" });
        }
        real(target, at);
      });
    linkPath(path.join(dir, "d"), path.join(dir, "ld"), "win32");
    expect(symlink).toHaveBeenLastCalledWith(
      path.join(dir, "d"),
      path.join(dir, "ld"),
      "junction",
    );
    linkPath(path.join(dir, "f"), path.join(dir, "lf"), "win32");
    expect(fs.lstatSync(path.join(dir, "lf")).isFile()).toBe(true);
    expect(() =>
      linkPath(path.join(dir, "f"), path.join(dir, "lx"), "darwin"),
    ).toThrow("EPERM");
  });
});
