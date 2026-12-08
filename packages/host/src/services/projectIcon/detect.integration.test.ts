/** Icon detection against a real git checkout. */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodePng } from "./image";

const emitHostEvent = vi.hoisted(() => vi.fn());
vi.mock("@argus/host/bus", () => ({ emitHostEvent }));
const capture = vi.hoisted(() => vi.fn());
vi.mock("../telemetry/telemetry", () => ({ capture }));

const { cachedProjectIcon, detectProjectIcon, resetProjectIconCache } =
  await import("./detect");
const { ICON_SCAN_VERSION, loadSavedIcon, saveIcon } = await import("./store");
const { projectDataDir } = await import("../session/metadata");

let repo: string;

function write(rel: string, bytes: Buffer | string): void {
  const full = path.join(repo, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, bytes);
}

function track(...rels: string[]): void {
  execFileSync("git", ["add", ...rels], { cwd: repo });
}

/** A square with a coloured stripe, so it isn't one flat colour. */
function icon(side: number, rgb: [number, number, number]): Buffer {
  const data = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const stripe = i % side < side / 4;
    data.set(stripe ? [255, 255, 255, 255] : [...rgb, 255], i * 4);
  }

  return encodePng({ width: side, height: side, data });
}

function colourOf(base64: string): number[] {
  const png = PNG.sync.read(Buffer.from(base64, "base64"));
  const i = (png.width * Math.floor(png.height / 2) + png.width - 1) * 4;

  return [...png.data.subarray(i, i + 3)];
}

function setUp(): void {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), "argus-icon-"));
  execFileSync("git", ["init", "-q"], { cwd: repo });
  resetProjectIconCache();
  emitHostEvent.mockClear();
  capture.mockClear();
}

function tearDown(): void {
  fs.rmSync(repo, { recursive: true, force: true });
}

describe("detectProjectIcon", () => {
  beforeEach(setUp);
  afterEach(tearDown);

  it("finds the image an asset catalog names, over a favicon", async () => {
    write("public/favicon.png", icon(64, [0, 0, 255]));
    write(
      "ios/Assets.xcassets/AppIcon.appiconset/Contents.json",
      JSON.stringify({ images: [{ filename: "Icon.png", size: "1024x1024" }] }),
    );
    write(
      "ios/Assets.xcassets/AppIcon.appiconset/Icon.png",
      icon(512, [255, 0, 0]),
    );
    track(".");

    const found = await detectProjectIcon(repo);

    expect(colourOf(found!)).toEqual([255, 0, 0]);
    expect(PNG.sync.read(Buffer.from(found!, "base64")).width).toBe(64);
  });

  it("follows an Expo config to its icon", async () => {
    write("app.json", JSON.stringify({ expo: { icon: "./assets/brand.png" } }));
    write("assets/brand.png", icon(256, [0, 128, 0]));
    track(".");

    expect(colourOf((await detectProjectIcon(repo))!)).toEqual([0, 128, 0]);
  });

  it("falls through a candidate that isn't a usable image", async () => {
    write("public/apple-touch-icon.png", "not a png");
    write("public/favicon.png", icon(48, [0, 0, 255]));
    track(".");

    expect(colourOf((await detectProjectIcon(repo))!)).toEqual([0, 0, 255]);
  });

  it("ignores untracked files", async () => {
    write("public/favicon.png", icon(64, [0, 0, 255]));

    await expect(detectProjectIcon(repo)).resolves.toBeNull();
  });

  it("is null outside a git checkout", async () => {
    await expect(
      detectProjectIcon(path.join(repo, "missing")),
    ).resolves.toBeNull();
  });
});

describe("cachedProjectIcon", () => {
  beforeEach(setUp);
  afterEach(tearDown);

  it("answers null at first, then the icon once the scan announces it", async () => {
    write("public/favicon.png", icon(64, [0, 0, 255]));
    track(".");

    expect(cachedProjectIcon(repo)).toBeNull();
    await vi.waitFor(() =>
      expect(emitHostEvent).toHaveBeenCalledWith("project:icons"),
    );
    expect(colourOf(cachedProjectIcon(repo)!)).toEqual([0, 0, 255]);
    expect(capture).toHaveBeenCalledWith("project_icon_detected", {
      source: "web",
    });
  });

  it("doesn't announce a scan that found nothing", async () => {
    cachedProjectIcon(repo);
    await vi.waitFor(() => expect(cachedProjectIcon(repo)).toBeNull());
    await new Promise((r) => setTimeout(r, 50));

    expect(emitHostEvent).not.toHaveBeenCalled();
    expect(capture).toHaveBeenCalledWith("project_icon_detected", {
      source: "none",
    });
  });
});

describe("saved icons", () => {
  beforeEach(setUp);
  afterEach(tearDown);

  const DAY = 24 * 60 * 60 * 1000;

  it("saves each scan, icon or not", async () => {
    write("public/favicon.png", icon(64, [0, 0, 255]));
    track(".");

    cachedProjectIcon(repo);
    await vi.waitFor(() => expect(loadSavedIcon(repo)).not.toBeNull());

    const saved = loadSavedIcon(repo)!;
    expect(saved.version).toBe(ICON_SCAN_VERSION);
    expect(colourOf(saved.icon!)).toEqual([0, 0, 255]);
  });

  it("shows a saved icon after a restart without scanning again", async () => {
    const savedIcon = icon(64, [255, 0, 0]).toString("base64");
    saveIcon(repo, {
      version: ICON_SCAN_VERSION,
      icon: savedIcon,
      checked_at: Date.now() - DAY / 2,
    });
    // On disk now, but a fresh scan would find this one instead.
    write("public/favicon.png", icon(64, [0, 0, 255]));
    track(".");

    expect(cachedProjectIcon(repo)).toBe(savedIcon);
    await new Promise((r) => setTimeout(r, 100));
    expect(cachedProjectIcon(repo)).toBe(savedIcon);
    expect(capture).not.toHaveBeenCalled();
  });

  it("shows a day-old icon while it scans for a newer one", async () => {
    const savedIcon = icon(64, [255, 0, 0]).toString("base64");
    saveIcon(repo, {
      version: ICON_SCAN_VERSION,
      icon: savedIcon,
      checked_at: Date.now() - DAY - 1,
    });
    write("public/favicon.png", icon(64, [0, 0, 255]));
    track(".");

    expect(cachedProjectIcon(repo)).toBe(savedIcon);
    await vi.waitFor(() =>
      expect(emitHostEvent).toHaveBeenCalledWith("project:icons"),
    );
    expect(colourOf(cachedProjectIcon(repo)!)).toEqual([0, 0, 255]);
    expect(colourOf(loadSavedIcon(repo)!.icon!)).toEqual([0, 0, 255]);
  });

  it("scans again when the detection rules have changed", async () => {
    saveIcon(repo, {
      version: ICON_SCAN_VERSION - 1,
      icon: null,
      checked_at: Date.now(),
    });
    write("public/favicon.png", icon(64, [0, 0, 255]));
    track(".");

    expect(cachedProjectIcon(repo)).toBeNull();
    await vi.waitFor(() =>
      expect(emitHostEvent).toHaveBeenCalledWith("project:icons"),
    );
    expect(loadSavedIcon(repo)!.version).toBe(ICON_SCAN_VERSION);
  });

  it("scans past a saved file it can't read", async () => {
    const file = path.join(projectDataDir(repo), "icon.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{ not json");
    write("public/favicon.png", icon(64, [0, 0, 255]));
    track(".");

    expect(cachedProjectIcon(repo)).toBeNull();
    await vi.waitFor(() =>
      expect(emitHostEvent).toHaveBeenCalledWith("project:icons"),
    );
    expect(loadSavedIcon(repo)!.icon).not.toBeNull();
  });
});
