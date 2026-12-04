import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serveUpdate } from "./updates";

const asset = (name: string) => ({
  name,
  url: `https://api.github.com/assets/${name}`,
  browser_download_url: `https://github.com/dl/${name}`,
  size: 1,
  updated_at: "",
});

const release = (tag: string, names: string[], prerelease = false) => ({
  tag_name: tag,
  name: tag,
  draft: false,
  prerelease,
  assets: names.map(asset),
});

// Newest first, as GitHub lists them: the Mac app's releases carry no Electron manifest.
const RELEASES = [
  release("v0.85.0-beta.1", ["argus-mac-beta.xml", "Argus-0.85.0-beta.1.zip"], true),
  release("v0.84.0", [
    "argus-mac-latest.xml",
    "Argus-0.84.0.zip",
    "Argus-0.84.0-arm64.dmg",
    "cutover-mac.yml",
  ]),
  release("v0.71.0", ["latest-mac.yml", "Argus-0.71.0-arm64-mac.zip"]),
];

const fetchMock = vi.fn(async (input: string | Request) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.endsWith("/releases/latest")) {
    return Response.json(RELEASES[1]);
  }
  if (url.includes("/releases?")) {
    return Response.json(url.includes("page=1") ? RELEASES : []);
  }
  const name = url.split("/assets/")[1];

  return name
    ? new Response(`<${name}>`, { headers: { "content-type": "text/plain" } })
    : new Response("nope", { status: 404 });
});

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => vi.unstubAllGlobals());

const get = (name: string) =>
  serveUpdate(`/updates/${name}`, { ARGUS_GITHUB_RELEASE_TOKEN: "t" });

describe("updates proxy", () => {
  it("serves an appcast from the newest release that has it", async () => {
    expect(await (await get("argus-mac-beta.xml")).text()).toBe(
      "<argus-mac-beta.xml>",
    );
    expect(await (await get("argus-mac-latest.xml")).text()).toBe(
      "<argus-mac-latest.xml>",
    );
  });

  it("resolves the latest DMG to the newest stable version", async () => {
    const res = await get("Argus-latest-arm64.dmg");
    expect(await res.text()).toBe("<Argus-0.84.0-arm64.dmg>");
    expect(res.headers.get("content-disposition")).toContain(
      "Argus-latest-arm64.dmg",
    );
  });

  it("keeps Electron installs on the last release with a channel manifest", async () => {
    expect(await (await get("latest-mac.yml")).text()).toBe("<latest-mac.yml>");
  });

  it("serves the cutover feed as a plain asset", async () => {
    expect(await (await get("cutover-mac.yml")).text()).toBe(
      "<cutover-mac.yml>",
    );
  });

  it("404s an unknown asset and an empty path", async () => {
    expect((await get("nothing.zip")).status).toBe(404);
    expect((await get("")).status).toBe(404);
  });
});
