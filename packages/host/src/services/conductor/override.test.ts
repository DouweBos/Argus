import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const paths = vi.hoisted(() => ({ bundled: "" }));
vi.mock("../tools/assets", () => ({ resolveAssetPath: () => paths.bundled }));

const { readCurrentLink } = await import("./current");
const { getConductorStatus, initConductorOverride } =
  await import("./override");

let home: string;
const savedHome = process.env.ARGUS_HOME;

function installed(dir: string, version: string): void {
  mkdirSync(path.join(dir, "bin"), { recursive: true });
  writeFileSync(path.join(dir, "bin", "conductor"), "");
  writeFileSync(path.join(dir, ".version"), version);
}

function pin(version: string): void {
  writeFileSync(
    path.join(home, "conductor.json"),
    JSON.stringify({ version: 1, overrideVersion: version }),
  );
}

describe("conductor override", () => {
  beforeEach(() => {
    home = mkdtempSync(path.join(tmpdir(), "argus-home-"));
    process.env.ARGUS_HOME = home;
    paths.bundled = path.join(home, "app", "conductor");
    installed(paths.bundled, "0.37.0");
  });

  afterEach(() => {
    process.env.ARGUS_HOME = savedHome;
    rmSync(home, { recursive: true, force: true });
  });

  describe("initConductorOverride", () => {
    it("drops a pin older than the bundled version and links current to it", () => {
      installed(path.join(home, "conductor", "0.36.1"), "0.36.1");
      pin("0.36.1");
      initConductorOverride();
      expect(getConductorStatus()).toMatchObject({
        overrideVersion: null,
        activeVersion: "0.37.0",
      });
      expect(readCurrentLink(path.join(home, "conductor"))).toBe(paths.bundled);
      expect(
        JSON.parse(readFileSync(path.join(home, "conductor.json"), "utf8")),
      ).toMatchObject({ overrideVersion: null });
    });

    it("keeps a newer installed pin and links current to it", () => {
      const dir = path.join(home, "conductor", "0.38.0");
      installed(dir, "0.38.0");
      pin("0.38.0");
      initConductorOverride();
      expect(getConductorStatus().activeVersion).toBe("0.38.0");
      expect(readCurrentLink(path.join(home, "conductor"))).toBe(dir);
    });
  });
});
