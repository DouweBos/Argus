import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disposableMatches, isSafeGlob, outermost } from "./disposable";

const DAY = 24 * 60 * 60 * 1000;

describe("disposableMatches", () => {
  let dir: string;
  let outside: string;

  function write(rel: string, body = "x"): void {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  }

  beforeEach(() => {
    const tmp = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "argus-disp-")),
    );
    dir = path.join(tmp, "slot-01");
    outside = path.join(tmp, "outside");
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null");
    execFileSync("git", ["init", "-q", "."], { cwd: dir });
    write(".gitignore", "*.profraw\nout/\n");
    write("keep.profraw", "tracked on purpose");
    execFileSync("git", ["add", "-A", "-f"], { cwd: dir });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  });

  it("matches ignored and untracked paths, never tracked ones", async () => {
    write("a.profraw");
    write("sub/b.profraw");
    write("out/one/x.o");
    write("out/two/y.o");
    await expect(
      disposableMatches(dir, [{ glob: "**/*.profraw" }, { glob: "out" }]),
    ).resolves.toEqual(["a.profraw", "out", "sub/b.profraw"]);
  });

  it("skips a directory that holds a tracked file", async () => {
    write("out/tracked.txt");
    execFileSync("git", ["add", "-f", "out/tracked.txt"], { cwd: dir });
    write("out/build.o");
    await expect(disposableMatches(dir, [{ glob: "out" }])).resolves.toEqual(
      [],
    );
  });

  it("doesn't follow a symlink out of the folder", async () => {
    fs.writeFileSync(path.join(outside, "secret.profraw"), "x");
    // A junction needs no admin rights on Windows; other platforms ignore the type.
    fs.symlinkSync(outside, path.join(dir, "link"), "junction");
    await expect(
      disposableMatches(dir, [{ glob: "**/*.profraw" }]),
    ).resolves.toEqual([]);
  });

  it("honours the age limit", async () => {
    write("old.profraw");
    write("new.profraw");
    const old = (Date.now() - 10 * DAY) / 1000;
    fs.utimesSync(path.join(dir, "old.profraw"), old, old);
    await expect(
      disposableMatches(dir, [{ glob: "*.profraw", older_than_days: 7 }]),
    ).resolves.toEqual(["old.profraw"]);
  });
});

describe("isSafeGlob", () => {
  it("rejects anything that could leave the folder", () => {
    expect(isSafeGlob("build/**")).toBe(true);
    expect(isSafeGlob("../x")).toBe(false);
    expect(isSafeGlob("/etc/*")).toBe(false);
    expect(isSafeGlob("!keep")).toBe(false);
    expect(isSafeGlob(".git/objects")).toBe(false);
  });
});

describe("outermost", () => {
  it("keeps only the outermost of nested matches", () => {
    expect(outermost(["a/b", "a", "ab", "a/b/c"])).toEqual(["a", "ab"]);
  });
});
