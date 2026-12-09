/**
 * Where a project keeps its app icon or favicon, ranked by how sure a match
 * makes us. Pure: takes the repo's tracked paths, so it is tested without disk.
 */

/** What a candidate is; manifests name their image inside the file. */
export type CandidateKind = "appiconset" | "expo" | "iconcomposer" | "image";

/** Where an icon came from, for telemetry. */
export type IconSource =
  | "android"
  | "app_icon"
  | "desktop"
  | "expo"
  | "favicon"
  | "icon_composer"
  | "project_setting"
  | "root"
  | "web";

export interface Candidate {
  /** Repo-relative, `/`-separated. */
  path: string;
  kind: CandidateKind;
  source: IconSource;
  /** Lower wins. */
  tier: number;
  /** Within a tier, lower wins (e.g. a bigger Android density). */
  rank: number;
}

/** The `git ls-files` pathspecs that can match a candidate; `classify` ignores case too. */
export const PATHSPECS = [
  ":(glob,icase)**/AppIcon.appiconset/Contents.json",
  ":(glob,icase)**/*.icon/icon.json",
  ":(glob,icase)**/app.json",
  ":(glob,icase)**/app.config.json",
  ":(glob,icase)**/src-tauri/icons/*.png",
  ":(glob,icase)**/build/icon.png",
  ":(glob,icase)**/res/mipmap-*/ic_launcher.png",
  ":(glob,icase)**/apple-touch-icon*.png",
  ":(glob,icase)**/app/icon.png",
  ":(glob,icase)**/app/apple-icon.png",
  ":(glob,icase)**/logo512.png",
  ":(glob,icase)**/logo192.png",
  ":(glob,icase)**/android-chrome-*.png",
  ":(glob,icase)**/favicon*.png",
  ":(glob,icase)**/favicon.ico",
  ":(glob,icase)icon.png",
  ":(glob,icase)logo.png",
];

/**
 * Folders whose icons belong to something else: dependencies, examples,
 * fixtures, scaffolding templates and tool chrome.
 */
const FOREIGN = new Set([
  "node_modules",
  "vendor",
  "pods",
  "third_party",
  "third-party",
  "external",
  "example",
  "examples",
  "sample",
  "samples",
  "demo",
  "demos",
  "fixture",
  "fixtures",
  "__fixtures__",
  "test",
  "tests",
  "__tests__",
  "testdata",
  "template",
  "templates",
  ".storybook",
  "storybook-static",
  "dist",
  ".build",
  "deriveddata",
]);

/** Deeper than this is too far from the project to speak for it. */
const MAX_DEPTH = 6;
/**
 * A declared Apple app icon says whose it is, so it's trusted deeper: native
 * targets of monorepos sit at `apps/<app>/targets/native/ios/<App>/…`.
 */
const APP_ICON_MAX_DEPTH = 10;

const ANDROID_DENSITY = ["xxxhdpi", "xxhdpi", "xhdpi", "hdpi", "mdpi"];
const TAURI_SIZES = ["icon.png", "128x128@2x.png", "128x128.png"];

/** A tracked path's candidate, or null if it isn't one we trust. */
export function classify(path: string): Candidate | null {
  const parts = path.split("/");
  const depth = parts.length - 1;
  if (depth > APP_ICON_MAX_DEPTH) {
    return null;
  }
  if (parts.slice(0, -1).some((p) => FOREIGN.has(p.toLowerCase()))) {
    return null;
  }
  const file = parts[depth]!.toLowerCase();
  const dir = (parts[depth - 1] ?? "").toLowerCase();

  // Tier 0: an Apple app's declared icon, an asset catalog's or Icon Composer's.
  if (dir === "appicon.appiconset" && file === "contents.json") {
    return {
      path,
      kind: "appiconset",
      source: "app_icon",
      tier: 0,
      rank: depth * 10,
    };
  }
  if (dir.endsWith(".icon") && dir.length > 5 && file === "icon.json") {
    return {
      path,
      kind: "iconcomposer",
      source: "icon_composer",
      tier: 0,
      // `AppIcon.icon` is the app's; any other `.icon` is an alternate.
      rank: depth * 10 + (dir === "appicon.icon" ? 0 : 5),
    };
  }
  if (depth > MAX_DEPTH) {
    return null;
  }

  // Tier 1: other declared icons.
  if ((file === "app.json" || file === "app.config.json") && depth <= 2) {
    return {
      path,
      kind: "expo",
      source: "expo",
      tier: 1,
      rank: depth * 10,
    };
  }
  if (dir === "icons" && parts[depth - 2] === "src-tauri") {
    const size = TAURI_SIZES.indexOf(file);

    return size < 0
      ? null
      : {
          path,
          kind: "image",
          source: "desktop",
          tier: 1,
          rank: depth * 10 + size,
        };
  }
  if (file === "icon.png" && dir === "build") {
    return {
      path,
      kind: "image",
      source: "desktop",
      tier: 1,
      rank: depth * 10,
    };
  }

  // Tier 2: Android's launcher icon, biggest density first.
  const mipmap = /^mipmap-(\w+)$/.exec(dir);
  if (mipmap && file === "ic_launcher.png" && parts[depth - 2] === "res") {
    const density = ANDROID_DENSITY.indexOf(mipmap[1]!);

    return density < 0
      ? null
      : {
          path,
          kind: "image",
          source: "android",
          tier: 2,
          rank: depth * 10 + density,
        };
  }

  // Tier 3: the web app's large icons.
  const web = [
    /^apple-touch-icon.*\.png$/,
    /^android-chrome-512x512\.png$/,
    /^logo512\.png$/,
    /^android-chrome-.*\.png$/,
    /^logo192\.png$/,
    /^favicon.*\.png$/,
  ].findIndex((re) => re.test(file));
  if ((file === "icon.png" || file === "apple-icon.png") && dir === "app") {
    return { path, kind: "image", source: "web", tier: 3, rank: depth * 10 };
  }
  if (web >= 0) {
    return {
      path,
      kind: "image",
      source: "web",
      tier: 3,
      rank: depth * 10 + web + 1,
    };
  }

  // Tier 4: the classic favicon.
  if (file === "favicon.ico") {
    return { path, kind: "image", source: "favicon", tier: 4, rank: depth };
  }

  // Tier 5: an icon at the root, if it turns out square.
  if (depth === 0 && (file === "icon.png" || file === "logo.png")) {
    return {
      path,
      kind: "image",
      source: "root",
      tier: 5,
      rank: file === "icon.png" ? 0 : 1,
    };
  }

  return null;
}

/** Tracked paths to candidates, most trusted first. */
export function rankCandidates(paths: readonly string[]): Candidate[] {
  return paths
    .map(classify)
    .filter((c): c is Candidate => c !== null)
    .sort(
      (a, b) =>
        a.tier - b.tier || a.rank - b.rank || a.path.localeCompare(b.path),
    );
}

/** An asset catalog's images, biggest first. */
export function appIconImages(contentsJson: string): string[] {
  const parsed = JSON.parse(contentsJson) as {
    images?: {
      filename?: string;
      size?: string;
      scale?: string;
      appearances?: unknown[];
    }[];
  };
  const pixels = (img: { size?: string; scale?: string }): number => {
    const points = Number.parseFloat(img.size ?? "") || 0;
    const scale = Number.parseFloat(img.scale ?? "1") || 1;

    return points * scale;
  };

  return (
    (parsed.images ?? [])
      // Dark and tinted variants are for the home screen, not a badge.
      .filter((img) => img.filename && !img.appearances?.length)
      .sort((a, b) => pixels(b) - pixels(a))
      .map((img) => img.filename!)
  );
}

/** The icon an Expo config names, relative to the config. */
export function expoIcon(appJson: string): string | null {
  const parsed = JSON.parse(appJson) as { expo?: { icon?: unknown } };
  const icon = parsed.expo?.icon;

  return typeof icon === "string" && icon.length > 0 ? icon : null;
}
