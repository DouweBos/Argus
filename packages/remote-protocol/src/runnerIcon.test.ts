import { describe, expect, it } from "vitest";
import { MAX_RUNNER_SVG_BYTES, svgToRunnerIcon } from "./runnerIcon";
import { RUNNER_MARKS } from "./runnerMarks";

const svg = (body: string, attrs = 'viewBox="0 0 24 24"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;

describe("svgToRunnerIcon", () => {
  it("keeps filled paths, their fill rule and the view box", () => {
    expect(
      svgToRunnerIcon(
        svg(
          '<title>Mark</title><path fill="currentColor" d="M0 0h24v24H0z"/><path fill-rule="evenodd" d="M1  1\n L2 2z"/>',
          'viewBox="-1 2 30 40" width="16"',
        ),
      ),
    ).toEqual({
      minX: -1,
      minY: 2,
      width: 30,
      height: 40,
      paths: [
        { d: "M0 0h24v24H0z", evenOdd: false },
        { d: "M1 1 L2 2z", evenOdd: true },
      ],
    });
  });

  it("falls back to width and height without a view box", () => {
    expect(
      svgToRunnerIcon(svg('<path d="M0 0h1z"/>', 'width="32" height="16"')),
    ).toMatchObject({
      width: 32,
      height: 16,
    });
  });

  it("drops unfilled paths, inheriting fill from the nearest group", () => {
    const icon = svgToRunnerIcon(
      svg(
        '<path d="M0 0h1z" fill="none"/><g fill="none"><path d="M1 1h1z"/><g fill="currentColor"><path d="M2 2h1z"/></g></g>',
        'viewBox="0 0 4 4" fill="none"',
      ),
    );
    expect(icon?.paths.map((p) => p.d)).toEqual(["M2 2h1z"]);
  });

  it.each([
    ["a script", '<script>alert(1)</script><path d="M0 0h1z"/>'],
    [
      "an image",
      '<image href="https://example.com/x.png"/><path d="M0 0h1z"/>',
    ],
    [
      "a foreign object",
      '<foreignObject><div/></foreignObject><path d="M0 0h1z"/>',
    ],
    ["a use reference", '<use href="#a"/><path d="M0 0h1z"/>'],
    ["a transform", '<path transform="scale(2)" d="M0 0h1z"/>'],
    ["a stroke", '<path stroke="red" d="M0 0h1z"/>'],
    [
      "a gradient",
      '<linearGradient id="g"/><path fill="url(#g)" d="M0 0h1z"/>',
    ],
    ["path data with markup", '<path d="M0 0&quot;onload=&quot;x"/>'],
    ["no paths", "<title>Empty</title>"],
  ])("refuses %s", (_, body) => {
    expect(svgToRunnerIcon(svg(body))).toBeNull();
  });

  it("never carries an event handler through", () => {
    const icon = svgToRunnerIcon(svg('<path onclick="alert(1)" d="M0 0h1z"/>'));
    expect(JSON.stringify(icon)).not.toContain("alert");
  });

  it("refuses doctypes, missing view boxes and oversized markup", () => {
    expect(
      svgToRunnerIcon(
        `<!DOCTYPE svg [<!ENTITY x "y">]>${svg('<path d="M0 0h1z"/>')}`,
      ),
    ).toBeNull();
    expect(svgToRunnerIcon('<svg><path d="M0 0h1z"/></svg>')).toBeNull();
    expect(
      svgToRunnerIcon(
        svg(`<path d="M0 0${" h1".repeat(MAX_RUNNER_SVG_BYTES)}"/>`),
      ),
    ).toBeNull();
  });
});

describe("runner marks", () => {
  it("has a mark with paths for every vendored runner", () => {
    expect(Object.keys(RUNNER_MARKS).length).toBeGreaterThan(10);
    for (const icon of Object.values(RUNNER_MARKS)) {
      expect(icon.paths.length).toBeGreaterThan(0);
    }
  });
});
