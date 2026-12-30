import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  pruneConductorInstalls,
  readCurrentLink,
  updateCurrentLink,
  withCurrentConductorPath,
} from "./current";

let root: string;

function install(version: string): string {
  const dir = path.join(root, version);
  mkdirSync(path.join(dir, "bin"), { recursive: true });
  writeFileSync(path.join(dir, ".version"), version);

  return dir;
}

describe("conductor current", () => {
  beforeEach(() => {
    root = path.join(mkdtempSync(path.join(tmpdir(), "conductor-root-")), "c");
  });

  afterEach(() => {
    rmSync(path.dirname(root), { recursive: true, force: true });
  });

  describe("updateCurrentLink", () => {
    it("creates the link, then swaps it to a new version", () => {
      const a = install("0.36.1");
      const b = install("0.37.0");
      updateCurrentLink(a, root);
      expect(readCurrentLink(root)).toBe(a);
      updateCurrentLink(b, root);
      expect(readCurrentLink(root)).toBe(b);
      expect(readlinkSync(path.join(root, "current"))).toBe(b);
      expect(existsSync(path.join(root, "current", ".version"))).toBe(true);
    });

    it("points at a tree outside the root, like the bundled one", () => {
      const bundled = path.join(path.dirname(root), "Resources", "conductor");
      mkdirSync(bundled, { recursive: true });
      updateCurrentLink(bundled, root);
      expect(readCurrentLink(root)).toBe(bundled);
    });
  });

  describe("withCurrentConductorPath", () => {
    // Fixed roots: the host's tmp dir isn't a valid path for the other platform.
    it("drops versioned conductor dirs and puts current/bin first", () => {
      const p = path.posix;
      const r = "/home/u/.argus/conductor";
      const value = [
        p.join(r, "0.36.1", "bin"),
        "/opt/homebrew/bin",
        p.join(r, "0.34.5", "bin"),
        p.join(r, "current", "bin"),
        "/usr/bin",
      ].join(":");
      expect(withCurrentConductorPath(value, r, "darwin")).toBe(
        [p.join(r, "current", "bin"), "/opt/homebrew/bin", "/usr/bin"].join(
          ":",
        ),
      );
    });

    it("does the same with Windows paths", () => {
      const p = path.win32;
      const r = "C:\\Users\\u\\.argus\\conductor";
      const value = [
        p.join(r, "0.36.1", "bin"),
        "C:\\Windows\\System32",
        p.join(r, "current", "bin"),
      ].join(";");
      expect(withCurrentConductorPath(value, r, "win32")).toBe(
        [p.join(r, "current", "bin"), "C:\\Windows\\System32"].join(";"),
      );
    });

    it("is idempotent", () => {
      const r = "/home/u/.argus/conductor";
      const once = withCurrentConductorPath("/usr/bin", r, "darwin");
      expect(withCurrentConductorPath(once, r, "darwin")).toBe(once);
    });
  });

  describe("pruneConductorInstalls", () => {
    it("keeps the active version and the newest other one", () => {
      for (const v of ["0.24.1", "0.34.5", "0.36.1", "0.37.0"]) {
        install(v);
      }
      updateCurrentLink(path.join(root, "0.37.0"), root);
      expect(pruneConductorInstalls("0.37.0", root).sort()).toEqual([
        "0.24.1",
        "0.34.5",
      ]);
      expect(existsSync(path.join(root, "0.36.1"))).toBe(true);
      expect(existsSync(path.join(root, "current"))).toBe(true);
    });

    it("keeps only the newest install when the bundled version is active", () => {
      for (const v of ["0.34.5", "0.36.1"]) {
        install(v);
      }
      expect(pruneConductorInstalls(null, root)).toEqual(["0.34.5"]);
    });
  });
});
