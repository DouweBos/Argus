/**
 * argus.houwert.dev/updates/*: Argus's release assets and update feeds, read
 * off its GitHub releases. Argus for Mac's Sparkle appcasts and archives, the
 * download links' `Argus-latest-arm64.dmg`, and the electron-updater feeds
 * (`<channel>-mac.yml`, `cutover-mac.yml`) Electron installs still poll.
 *
 *   /updates/<channel>-mac.yml(.blockmap)  newest release on that channel tier that carries one
 *   /updates/Argus-latest-<arch>.<ext>     the newest stable release carrying that package (dmg, msi, deb, AppImage)
 *   /updates/<filename>                    that asset from the newest release that has it
 *   /updates/desktop-<channel>.json        Argus for Windows and Linux's feed (desktopUpdates.ts)
 *
 * Channel manifests only come from releases that carry one: Argus for Mac's
 * releases have none, and an Electron desktop that hasn't migrated must still
 * find the last Electron build. Migrated ones follow `cutover-mac.yml`.
 */

export interface UpdatesEnv {
  /** A contents:read token: the API's asset endpoint refuses anonymous Worker traffic. */
  ARGUS_GITHUB_RELEASE_TOKEN?: string;
  /** Defaults to `DouweBos/Argus`. */
  ARGUS_GITHUB_REPO?: string;
}

export const UPDATES_BASE = "/updates/";
const USER_AGENT = "argus.houwert.dev-updates";

interface GitHubReleaseAsset {
  name: string;
  url: string; // api url, used for authenticated downloads
  browser_download_url: string;
  size: number;
  updated_at: string;
}

export interface GitHubRelease {
  tag_name: string;
  name: string;
  draft: boolean;
  prerelease: boolean;
  assets: GitHubReleaseAsset[];
}

const CACHE_TTL_RELEASE_SECONDS = 60;
// Cloudflare's edge cache for the release listings; `cf` isn't in the DOM's RequestInit.
const CACHED = {
  cf: { cacheTtl: CACHE_TTL_RELEASE_SECONDS, cacheEverything: true },
} as RequestInit;

async function fetchLatestRelease(
  repo: string,
  token: string | undefined,
): Promise<GitHubRelease> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(
    `https://api.github.com/repos/${repo}/releases/latest`,
    {
      ...CACHED,
      headers,
    },
  );
  if (!res.ok) {
    throw new Response(
      `Upstream GitHub returned ${res.status} fetching latest release`,
      { status: 502 },
    );
  }
  return (await res.json()) as GitHubRelease;
}

const RELEASES_PAGE_SIZE = 100;
const RELEASES_MAX_PAGES = 10;

/**
 * One page of releases, newest first. GitHub's listing can trail a new release
 * by over an hour while `/releases/latest` already has it, so page 1 leads
 * with the latest release whenever the listing doesn't carry it yet.
 */
async function fetchReleasesPage(
  repo: string,
  token: string | undefined,
  page: number,
): Promise<GitHubRelease[]> {
  if (page !== 1) {
    return fetchListingPage(repo, token, page);
  }
  const [listing, latest] = await Promise.all([
    fetchListingPage(repo, token, page),
    fetchLatestRelease(repo, token).catch(() => null),
  ]);
  if (!latest || listing.some((r) => r.tag_name === latest.tag_name)) {
    return listing;
  }

  return [latest, ...listing];
}

async function fetchListingPage(
  repo: string,
  token: string | undefined,
  page: number,
): Promise<GitHubRelease[]> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(
    `https://api.github.com/repos/${repo}/releases?per_page=${RELEASES_PAGE_SIZE}&page=${page}`,
    {
      ...CACHED,
      headers,
    },
  );
  if (!res.ok) {
    throw new Response(
      `Upstream GitHub returned ${res.status} listing releases (page ${page})`,
      { status: 502 },
    );
  }
  return (await res.json()) as GitHubRelease[];
}

/**
 * Walk paginated /releases looking for the first match. Returns undefined
 * if no release passes `predicate` within `RELEASES_MAX_PAGES` pages — at
 * which point the caller decides whether that's a 404 or a fallback.
 *
 * The page walk matters because `releases?per_page=N` only returns the most
 * recent N releases, ordered by creation. With many betas between stable
 * cuts the requested asset (or the matching channel release) can fall off
 * the first page and we'd silently 404 / mis-resolve.
 */
async function findRelease(
  repo: string,
  token: string | undefined,
  predicate: (r: GitHubRelease) => boolean,
): Promise<GitHubRelease | undefined> {
  for (let page = 1; page <= RELEASES_MAX_PAGES; page++) {
    const batch = await fetchReleasesPage(repo, token, page);
    const match = batch.find(predicate);
    if (match) return match;
    if (batch.length < RELEASES_PAGE_SIZE) return undefined;
  }
  return undefined;
}

export type Channel = "latest" | "beta" | "alpha";

// Channel tiers: each channel sees its own releases plus everything more
// stable. Beta testers get stable releases too (so they don't go silent
// when a stable cut outpaces the latest beta); alpha testers get all of
// the above. A user opted into a less-stable channel implicitly accepts
// every release at or below it.
const CHANNEL_INCLUDES: Record<Channel, Set<Channel>> = {
  alpha: new Set<Channel>(["latest", "beta", "alpha"]),
  beta: new Set<Channel>(["latest", "beta"]),
  latest: new Set<Channel>(["latest"]),
};

function hasElectronManifest(release: GitHubRelease): boolean {
  return release.assets.some((a) =>
    /^(latest|beta|alpha)-mac\.yml$/.test(a.name),
  );
}

function releaseChannel(release: GitHubRelease): Channel | null {
  if (/-alpha(?:\.|$)/.test(release.tag_name)) return "alpha";
  if (/-beta(?:\.|$)/.test(release.tag_name)) return "beta";
  if (release.prerelease) return null; // unknown prerelease tag — ignore
  return "latest";
}

// Compare semver tags numerically so `v0.10.0` beats `v0.9.5` even though
// GitHub's createdAt order would also normally hold. Stable > prerelease at
// equal core version. Returns positive if `a` is newer.
function compareVersions(aTag: string, bTag: string): number {
  const parse = (tag: string) => {
    const m = tag
      .replace(/^v/, "")
      .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
    if (!m) return null;
    return {
      core: [Number(m[1]), Number(m[2]), Number(m[3])] as [
        number,
        number,
        number,
      ],
      pre: m[4] ?? "",
    };
  };
  const a = parse(aTag);
  const b = parse(bTag);
  if (!a || !b) return aTag.localeCompare(bTag);
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i];
  }
  // Stable (no prerelease) outranks any prerelease at equal core.
  if (a.pre === "" && b.pre !== "") return 1;
  if (a.pre !== "" && b.pre === "") return -1;
  return a.pre.localeCompare(b.pre);
}

/**
 * The highest-versioned release in `channel`'s tier that `carries` accepts.
 * Walks newest-first and stops at the first page that holds a stable match:
 * anything older is older by definition, so further pages can't beat it.
 */
export async function newestOnChannel(
  repo: string,
  token: string | undefined,
  channel: Channel,
  carries: (r: GitHubRelease) => boolean,
): Promise<GitHubRelease | undefined> {
  const allowed = CHANNEL_INCLUDES[channel];
  let best: GitHubRelease | undefined;
  for (let page = 1; page <= RELEASES_MAX_PAGES; page++) {
    const batch = await fetchReleasesPage(repo, token, page);
    let sawStable = false;
    for (const r of batch) {
      if (r.draft || !carries(r)) continue;
      const c = releaseChannel(r);
      if (!c || !allowed.has(c)) continue;
      if (c === "latest") sawStable = true;
      if (!best || compareVersions(r.tag_name, best.tag_name) > 0) {
        best = r;
      }
    }
    if (sawStable) break;
    if (batch.length < RELEASES_PAGE_SIZE) break;
  }

  return best;
}

/**
 * Resolve the release that should serve `requestedName`.
 *
 * - `<channel>-mac.yml` (and its blockmap) → newest release across the
 *   channel's tier set (alpha ⊇ beta ⊇ stable). This means a beta tester
 *   on `beta-mac.yml` automatically gets a newer stable release if one
 *   shipped after the last beta — they never go silent on updates.
 * - Anything else (installer/blockmap with a pinned version in the name,
 *   e.g. `Argus-0.21.0-beta.0-arm64.dmg`) → the release whose assets
 *   contain that exact filename, regardless of prerelease state.
 */
async function resolveRelease(
  repo: string,
  token: string | undefined,
  requestedName: string,
): Promise<GitHubRelease> {
  const channelMatch = requestedName.match(
    /^(latest|beta|alpha)-mac\.yml(\.blockmap)?$/,
  );
  if (channelMatch) {
    const channel = channelMatch[1] as Channel;
    if (channel === "latest") {
      // Stable channel: GitHub's /releases/latest endpoint already excludes
      // prereleases and is cheaper than walking pages.
      const latest = await fetchLatestRelease(repo, token);
      if (hasElectronManifest(latest)) return latest;
      const electron = await findRelease(
        repo,
        token,
        (r) =>
          !r.draft && releaseChannel(r) === "latest" && hasElectronManifest(r),
      );
      if (!electron) {
        throw new Response(`No release carries ${requestedName}`, {
          status: 404,
        });
      }
      return electron;
    }
    const best = await newestOnChannel(repo, token, channel, hasElectronManifest);
    if (!best) {
      throw new Response(
        `No release found for ${requestedName} on the ${channel} channel`,
        { status: 404 },
      );
    }
    return best;
  }

  // Installer / blockmap with the version in the filename. Search across
  // all recent releases (including prereleases) for the asset.
  const match = await findRelease(
    repo,
    token,
    (r) => !r.draft && r.assets.some((a) => a.name === requestedName),
  );
  if (match) return match;

  // `Argus-latest-x64.msi` and friends: the newest stable release that built that
  // package, since a release only carries the platforms that changed.
  if (requestedName.includes("latest")) {
    const stable = await findRelease(
      repo,
      token,
      (r) =>
        !r.draft &&
        releaseChannel(r) === "latest" &&
        pickAsset(r, requestedName) !== undefined,
    );
    if (stable) return stable;
  }

  return fetchLatestRelease(repo, token);
}

function pickAsset(
  release: GitHubRelease,
  requested: string,
): GitHubReleaseAsset | undefined {
  const versionTag = release.tag_name.replace(/^v/, "");

  // Exact filename match wins.
  const exact = release.assets.find((a) => a.name === requested);
  if (exact) return exact;

  // Replace literal "latest" in the requested name with the resolved version.
  const resolved = requested.replace(/latest/g, versionTag);
  const resolvedMatch = release.assets.find((a) => a.name === resolved);
  if (resolvedMatch) return resolvedMatch;

  // Manifest fallback: a request for `<channel>-mac.yml(.blockmap)?` is
  // satisfied by whatever channel manifest the chosen release actually
  // carries. This matters when, say, a beta client requests
  // `beta-mac.yml` but the resolver picked a newer stable release whose
  // assets only include `latest-mac.yml`. The yml body is channel-agnostic
  // (no channel field — only version/files/notes), so swapping is safe.
  const manifestMatch = requested.match(
    /^(latest|beta|alpha)-mac\.yml(\.blockmap)?$/,
  );
  if (manifestMatch) {
    const suffix = manifestMatch[2] ?? "";
    for (const channel of ["latest", "beta", "alpha"] as const) {
      const candidate = `${channel}-mac.yml${suffix}`;
      const found = release.assets.find((a) => a.name === candidate);
      if (found) return found;
    }
  }

  return undefined;
}

export async function streamAsset(
  asset: GitHubReleaseAsset,
  token: string | undefined,
  requestedName: string,
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/octet-stream",
    "User-Agent": USER_AGENT,
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const upstream = await fetch(asset.url, {
    headers,
    redirect: "follow",
  });
  if (!upstream.ok || !upstream.body) {
    return new Response(
      `Upstream GitHub returned ${upstream.status} for asset ${asset.name}`,
      { status: 502 },
    );
  }

  const respHeaders = new Headers();
  const passthrough = [
    "content-type",
    "content-length",
    "etag",
    "last-modified",
  ];
  for (const key of passthrough) {
    const v = upstream.headers.get(key);
    if (v) respHeaders.set(key, v);
  }
  respHeaders.set(
    "content-disposition",
    `attachment; filename="${requestedName}"`,
  );
  respHeaders.set("cache-control", "public, max-age=300");

  return new Response(upstream.body, {
    status: 200,
    headers: respHeaders,
  });
}

/** Serves `/updates/<name>`; `name` may not be empty. */
export async function serveUpdate(
  pathname: string,
  env: UpdatesEnv,
): Promise<Response> {
  const repo = env.ARGUS_GITHUB_REPO || "DouweBos/Argus";
  const requestedName = decodeURIComponent(pathname.slice(UPDATES_BASE.length));
  if (!requestedName) {
    return new Response("Argus updates. Specify an asset path.", {
      status: 404,
    });
  }

  try {
    const release = await resolveRelease(
      repo,
      env.ARGUS_GITHUB_RELEASE_TOKEN,
      requestedName,
    );
    const asset = pickAsset(release, requestedName);
    if (!asset) {
      return new Response(
        `Asset "${requestedName}" not found on Argus release ${release.tag_name}`,
        { status: 404 },
      );
    }

    return await streamAsset(
      asset,
      env.ARGUS_GITHUB_RELEASE_TOKEN,
      requestedName,
    );
  } catch (err) {
    if (err instanceof Response) {
      return err;
    }
    const message = err instanceof Error ? err.message : String(err);

    return new Response(`Argus updates error: ${message}`, { status: 500 });
  }
}
