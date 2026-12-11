import { describe, expect, it } from "vitest";
import { cleanupNote } from "./cleanupNote";

describe("cleanupNote", () => {
  it("says what it freed, then each path it couldn't delete", () => {
    expect(
      cleanupNote({
        freed_bytes: 35_712_000_000,
        deleted: ["~/a"],
        missing: [],
        failed: [{ path: "~/x", error: "EACCES" }],
      }),
    ).toEqual(["Freed 35.7 GB.", "Couldn't delete ~/x: EACCES"]);
  });
});
