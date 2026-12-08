import { describe, expect, it } from "vitest";
import { projectIconSrc } from "./projectIcon";

describe("projectIconSrc", () => {
  it("makes a data URL of the project's PNG", () => {
    expect(projectIconSrc({ icon_png: "iVBORw0KGgo=" })).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
  });

  it("leaves the initials when there is no icon", () => {
    expect(projectIconSrc({ icon_png: null })).toBeUndefined();
    expect(projectIconSrc({})).toBeUndefined();
    expect(projectIconSrc({ icon_png: "" })).toBeUndefined();
    expect(projectIconSrc(undefined)).toBeUndefined();
  });
});
