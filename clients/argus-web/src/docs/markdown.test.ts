import { describe, expect, it } from "vitest";
import { headingSlugger, rewriteHref, stripFirstH1 } from "./markdown";

const slugByFile = new Map([
  ["app-settings.md", "app-settings"],
  ["telemetry-events.md", "telemetry"],
]);

describe("docs markdown", () => {
  it("slugs headings the way GitHub does", () => {
    const slug = headingSlugger();
    expect(slug("Automations — how far automations may go here")).toBe(
      "automations--how-far-automations-may-go-here",
    );
    expect(slug("The `run` field")).toBe("the-run-field");
    expect(slug("Usage")).toBe("usage");
    expect(slug("Usage")).toBe("usage-1");
  });

  it("links published docs to their pages and the rest to GitHub", () => {
    expect(rewriteHref("./app-settings.md#autonomy", "a.md", slugByFile)).toBe(
      "/docs/app-settings#autonomy",
    );
    expect(rewriteHref("telemetry-events.md", "a.md", slugByFile)).toBe(
      "/docs/telemetry",
    );
    expect(rewriteHref("../clients/apple/README.md", "a.md", slugByFile)).toBe(
      "https://github.com/DouweBos/Argus/blob/main/clients/apple/README.md",
    );
    expect(rewriteHref("routing.md", "a.md", slugByFile)).toBe(
      "https://github.com/DouweBos/Argus/blob/main/docs/routing.md",
    );
  });

  it("moves old houwert.dev doc links here and leaves other URLs alone", () => {
    expect(
      rewriteHref("https://houwert.dev/argus/docs/cli#mcp", "a.md", slugByFile),
    ).toBe("/docs/cli#mcp");
    expect(rewriteHref("/argus/docs/git", "a.md", slugByFile)).toBe("/docs/git");
    expect(rewriteHref("https://houwert.dev/argus/docs", "a.md", slugByFile)).toBe(
      "/docs/",
    );
    expect(rewriteHref("https://example.com/x.md", "a.md", slugByFile)).toBe(
      "https://example.com/x.md",
    );
    expect(rewriteHref("#usage", "a.md", slugByFile)).toBe("#usage");
  });

  it("drops the leading title", () => {
    expect(stripFirstH1("# Title\n\nBody\n\n# Later")).toBe("Body\n\n# Later");
  });
});
