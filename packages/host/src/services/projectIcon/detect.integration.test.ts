/** Icon detection against a real git checkout. */

import type * as Git from "../session/git";
import type * as Logger from "@argus/host/logger";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveHostArgusConfig } from "../userProjectSettings/store";
import { encodePng } from "./image";

const emitHostEvent = vi.hoisted(() => vi.fn());
vi.mock("@argus/host/bus", () => ({ emitHostEvent }));
const capture = vi.hoisted(() => vi.fn());
vi.mock("../telemetry/telemetry", () => ({ capture }));
const gitCalls = vi.hoisted(() => vi.fn());
vi.mock("../session/git", async (importOriginal) => {
  const actual = await importOriginal<typeof Git>();

  return {
    ...actual,
    git: (...args: Parameters<typeof actual.git>) => {
      gitCalls(...args);

      return actual.git(...args);
    },
  };
});
const warned = vi.hoisted(() => vi.fn());
vi.mock("@argus/host/logger", async (importOriginal) => {
  const actual = await importOriginal<typeof Logger>();

  return {
    ...actual,
    createLogger: (name: string) => {
      const logger = actual.createLogger(name);
      const warn = logger.warn.bind(logger);
      logger.warn = (...args: Parameters<typeof warn>) => {
        warned(...args);
        warn(...args);
      };

      return logger;
    },
  };
});

const {
  RETRY_MS,
  cachedProjectIcon,
  detectProjectIcon,
  resetProjectIconCache,
} = await import("./detect");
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
  gitCalls.mockClear();
  warned.mockClear();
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

  it("puts an Apple app icon before a shallower Expo icon", async () => {
    write("runtime/app.json", JSON.stringify({ expo: { icon: "./icon.png" } }));
    write("runtime/icon.png", icon(256, [0, 128, 0]));
    write(
      "apps/ios/App/Resources/Assets.xcassets/AppIcon.appiconset/Contents.json",
      JSON.stringify({ images: [{ filename: "Icon.png", size: "1024x1024" }] }),
    );
    write(
      "apps/ios/App/Resources/Assets.xcassets/AppIcon.appiconset/Icon.png",
      icon(256, [255, 0, 0]),
    );
    track(".");

    expect(colourOf((await detectProjectIcon(repo))!)).toEqual([255, 0, 0]);
  });

  it("finds an app icon deep in a monorepo's native target", async () => {
    const dir =
      "apps/plex/targets/native/ios/Plex/Images.xcassets/AppIcon.appiconset";
    write(
      `${dir}/Contents.json`,
      JSON.stringify({ images: [{ filename: "Icon.png", size: "1024x1024" }] }),
    );
    write(`${dir}/Icon.png`, icon(256, [255, 0, 0]));
    track(".");

    expect(colourOf((await detectProjectIcon(repo))!)).toEqual([255, 0, 0]);
  });

  it("flattens an Icon Composer icon: its fill under its layers", async () => {
    const glyph = new Uint8Array(1024 * 1024 * 4);
    for (let y = 384; y < 640; y++) {
      for (let x = 384; x < 640; x++) {
        glyph.set([0, 0, 255, 255], (y * 1024 + x) * 4);
      }
    }
    write(
      "app/App/AppIcon.icon/icon.json",
      JSON.stringify({
        "fill-specializations": [
          { value: { solid: "srgb:1.0,0.0,0.0,1.0" } },
          { appearance: "dark", value: { solid: "srgb:0,0,0,1" } },
        ],
        groups: [
          {
            layers: [
              {
                "image-name-specializations": [
                  { value: "glyph.png" },
                  { appearance: "dark", value: "glyph-dark.png" },
                ],
              },
            ],
          },
        ],
      }),
    );
    write(
      "app/App/AppIcon.icon/Assets/glyph.png",
      encodePng({ width: 1024, height: 1024, data: glyph }),
    );
    track(".");

    const png = PNG.sync.read(
      Buffer.from((await detectProjectIcon(repo))!, "base64"),
    );
    const at = (x: number, y: number) => [
      ...png.data.subarray(
        (y * png.width + x) * 4,
        (y * png.width + x) * 4 + 3,
      ),
    ];
    expect(at(2, 2)).toEqual([255, 0, 0]);
    expect(at(png.width / 2, png.height / 2)).toEqual([0, 0, 255]);
  });

  it("uses the project's icon setting over anything it finds", async () => {
    write(
      "ios/Assets.xcassets/AppIcon.appiconset/Contents.json",
      JSON.stringify({ images: [{ filename: "Icon.png", size: "1024x1024" }] }),
    );
    write(
      "ios/Assets.xcassets/AppIcon.appiconset/Icon.png",
      icon(256, [255, 0, 0]),
    );
    write("art/app-icons/Blue.png", icon(256, [0, 0, 255]));
    saveHostArgusConfig(repo, { icon: "art/app-icons/Blue.png" });
    track(".");

    expect(colourOf((await detectProjectIcon(repo))!)).toEqual([0, 0, 255]);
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
    await vi.waitFor(() =>
      expect(capture).toHaveBeenCalledWith("project_icon_detected", {
        source: "none",
      }),
    );

    expect(emitHostEvent).not.toHaveBeenCalled();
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
    // A scan's first step is synchronous, so none started.
    expect(gitCalls).not.toHaveBeenCalled();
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

  describe("after a failed scan", () => {
    afterEach(() => vi.useRealTimers());

    it("keeps the icon and tries again after RETRY_MS, not a day", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      // Saved, stale, and its folder gone: the scan fails rather than finding nothing.
      const gone = path.join(repo, "unmounted");
      const savedIcon = icon(64, [255, 0, 0]).toString("base64");
      saveIcon(gone, {
        version: ICON_SCAN_VERSION,
        icon: savedIcon,
        checked_at: Date.now() - DAY - 1,
      });

      expect(cachedProjectIcon(gone)).toBe(savedIcon);
      await vi.waitFor(() => expect(warned).toHaveBeenCalledTimes(1));
      expect(gitCalls).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.now() + RETRY_MS - 1000);
      expect(cachedProjectIcon(gone)).toBe(savedIcon);
      expect(gitCalls).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.now() + 2000);
      expect(cachedProjectIcon(gone)).toBe(savedIcon);
      expect(gitCalls).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(warned).toHaveBeenCalledTimes(2));
      expect(capture).not.toHaveBeenCalled();
    });
  });
});
