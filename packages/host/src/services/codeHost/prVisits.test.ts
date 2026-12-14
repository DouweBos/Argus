import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lastVisit, recordVisit, resetVisits } from "./prVisits";

describe("prVisits", () => {
  let home: string;
  const saved = process.env.ARGUS_HOME;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-visits-"));
    process.env.ARGUS_HOME = home;
    resetVisits();
  });

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = saved;
    }
    resetVisits();
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("is null before the first visit, so clients can say so", () => {
    expect(lastVisit("g/sub/p", 4)).toBeNull();
  });

  it("finds a GitLab subgroup project's visit under its full path", () => {
    // Recorded from the client's owner + repo; looked up by the detail's fullPath.
    recordVisit("group/sub/p", 4, new Date("2026-03-01T00:00:00Z"));
    resetVisits();
    expect(lastVisit("Group/Sub/P", 4)).toBe("2026-03-01T00:00:00.000Z");
    expect(lastVisit("group/sub/p", 5)).toBeNull();
  });
});
