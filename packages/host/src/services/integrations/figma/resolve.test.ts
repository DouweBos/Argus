import { describe, expect, it } from "vitest";
import {
  containerTarget,
  containerText,
  figmaFailure,
  MAX_LISTED_FRAMES,
} from "./resolve";

describe("containerText", () => {
  it("groups frames by section and gives the way to fetch one", () => {
    const text = containerText({
      kind: "container",
      id: "96:10717",
      name: "Jason",
      type: "CANVAS",
      total: 3,
      frames: [
        {
          id: "96:2",
          name: "Home",
          type: "FRAME",
          width: 1920,
          height: 1080,
          section: "TV",
        },
        {
          id: "96:9",
          name: "Inner",
          type: "SECTION",
          width: 10,
          height: 10,
          section: "TV",
        },
        {
          id: "96:6",
          name: "Loose",
          type: "FRAME",
          width: 390,
          height: 844,
          section: null,
        },
      ],
    });

    expect(text).toBe(
      [
        '# "Jason" is a page (CANVAS 96:10717), not a frame',
        "",
        'It holds 3 frames. Call figma_get_frame again with the same url and one of these as `node_id` (or a link with ?node-id=<id>, ":" as "-") to get that frame.',
        "",
        "## Section: TV",
        "- 96:2 Home — 1920×1080",
        "- 96:9 Inner (SECTION) — 10×10",
        "",
        "## On the page",
        "- 96:6 Loose — 390×844",
      ].join("\n"),
    );
  });

  it("caps long pages and counts the rest", () => {
    const frames = Array.from({ length: MAX_LISTED_FRAMES + 7 }, (_, i) => ({
      id: `1:${i}`,
      name: `F${i}`,
      type: "FRAME",
    }));
    const target = containerTarget({
      id: "1:0",
      name: "P",
      type: "CANVAS",
      children: frames,
    });

    expect(target.frames).toHaveLength(MAX_LISTED_FRAMES);
    expect(target.total).toBe(MAX_LISTED_FRAMES + 7);
    expect(containerText(target)).toMatch(/7 more frames not listed\.$/);
  });
});

describe("figmaFailure", () => {
  it.each([
    ['"x" is a FigJam board, not a Figma design file: …', "bad_url"],
    ["Node 1:2 isn't in Figma file K: …", "not_found"],
    ["No access to Figma file K (HTTP 403): …", "no_access"],
    ['Node 5:9 ("G") is a GROUP, not a frame: …', "unsupported_type"],
    [
      'Node 1:1 ("P") is a page (CANVAS) with 3 frames, not a single frame.',
      "unsupported_type",
    ],
    ["Figma is rate-limiting requests (HTTP 429).", "rate_limited"],
    ["Figma's API failed (HTTP 503).", "api_error"],
    ["boom", "other"],
  ])("%s → %s", (message, outcome) => {
    expect(figmaFailure(message)).toBe(outcome);
  });
});
