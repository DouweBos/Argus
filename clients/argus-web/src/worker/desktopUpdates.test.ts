import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isDesktopFeed, serveDesktopFeed } from "./desktopUpdates";

const asset = (name: string, tag: string) => ({
  name,
  url: `https://api.github.com/assets/${tag}/${name}`,
  browser_download_url: `https://github.com/dl/${name}`,
  size: 1,
  updated_at: "",
});

const release = (tag: string, names: string[], prerelease = false) => ({
  tag_name: tag,
  name: tag,
  draft: false,
  prerelease,
  assets: names.map((name) => asset(name, tag)),
});

// Newest first, as GitHub lists them; v0.85.1 shipped no desktop build.
const RELEASES = [
  release("v0.87.0-alpha.2", ["desktop-alpha.json"], true),
  release("v0.86.0-beta.1", ["desktop-beta.json"], true),
  release("v0.85.1", ["Argus-0.85.1.zip"]),
  release("v0.85.0", ["desktop-latest.json", "Argus-0.85.0-x64.msi"]),
];

const fetchMock = vi.fn(async (input: string | Request) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.includes("/releases?")) {
    return Response.json(url.includes("page=1") ? RELEASES : []);
  }

  return new Response(`<${url.split("/assets/")[1]}>`, {
    headers: { "content-type": "application/octet-stream" },
  });
});

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => vi.unstubAllGlobals());

const get = (channel: string) =>
  serveDesktopFeed(`/updates/desktop-${channel}.json`, {
    ARGUS_GITHUB_RELEASE_TOKEN: "t",
  });

describe("desktop update feed", () => {
  it("serves stable from the newest stable release with a desktop build", async () => {
    const res = await get("latest");
    expect(await res.text()).toBe("<v0.85.0/desktop-latest.json>");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("content-disposition")).toBeNull();
  });

  it("tiers pre-release channels over the more stable ones", async () => {
    expect(await (await get("beta")).text()).toBe(
      "<v0.86.0-beta.1/desktop-beta.json>",
    );
    expect(await (await get("alpha")).text()).toBe(
      "<v0.87.0-alpha.2/desktop-alpha.json>",
    );
  });

  it("only claims the three feed paths", () => {
    expect(isDesktopFeed("/updates/desktop-beta.json")).toBe(true);
    expect(isDesktopFeed("/updates/desktop-nightly.json")).toBe(false);
    expect(isDesktopFeed("/updates/Argus-0.85.0-x64.msi")).toBe(false);
  });
});
