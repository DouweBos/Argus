import { describe, expect, it } from "vitest";
import {
  formatReleaseDate,
  parseChangelog,
  releaseAnchor,
  releaseCadence,
} from "./releases";

const CHANGELOG = `# argus

## 0.10.0

### Minor Changes

- abc1234: Adds a thing.

### Patch Changes

- Updated dependencies [7772de5]
  - @argus/peacock@0.29.0

## 0.10.0-beta.1

### Minor Changes

- 1111111: Beta only.

## 0.9.1 (2026-11-01)

### Patch Changes

- def5678: Fixes a thing
  over two lines.
- Updated dependencies [7772de5]
  - @argus/peacock@0.28.0

## 0.9.0

### Patch Changes

- Updated dependencies [a3951d2]
`;

describe("changelog", () => {
  const releases = parseChangelog(
    CHANGELOG,
    new Map([["v0.10.0", "2026-12-02"]]),
  );

  it("keeps production releases with content, newest first", () => {
    expect(releases.map((r) => r.version)).toEqual(["0.10.0", "0.9.1"]);
  });

  it("dates from the heading, else the tag", () => {
    expect(releases.map((r) => r.date)).toEqual(["2026-12-02", "2026-11-01"]);
  });

  it("strips hashes, dependency bumps and empty sections", () => {
    expect(releases[0].body).toBe("### New\n\n- Adds a thing.");
    expect(releases[1].body).toBe(
      "### Fixes\n\n- Fixes a thing\n  over two lines.",
    );
  });

  it("counts releases in the window", () => {
    const cadence = releaseCadence(releases, new Date("2026-12-04T10:00:00Z"));
    expect(cadence).toEqual({
      count: 1,
      days: 30,
      latest: { version: "0.10.0", date: "2026-12-02" },
    });
  });

  it("formats dates and anchors", () => {
    expect(formatReleaseDate("2026-12-02")).toBe("December 2, 2026");
    expect(releaseAnchor("0.84.0")).toBe("v0-84-0");
  });
});
