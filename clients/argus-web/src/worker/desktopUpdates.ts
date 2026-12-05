/**
 * argus.houwert.dev/updates/desktop-<channel>.json: the update feed of Argus
 * for Windows and Linux (direct downloads; Store installs update through the
 * Store). The release workflow attaches it to every release with a desktop
 * build; its package URLs go through `/updates/<filename>`.
 *
 * Channels tier like the Mac's: alpha sees beta and stable releases, beta sees
 * stable. The feed body names no channel, so any release's copy serves.
 */

import {
  type Channel,
  type GitHubRelease,
  newestOnChannel,
  streamAsset,
  type UpdatesEnv,
} from "./updates";

const FEED = /^\/updates\/desktop-(latest|beta|alpha)\.json$/;
const FEED_ASSET = /^desktop-(latest|beta|alpha)\.json$/;

export function isDesktopFeed(pathname: string): boolean {
  return FEED.test(pathname);
}

function feedAsset(release: GitHubRelease) {
  return release.assets.find((a) => FEED_ASSET.test(a.name));
}

export async function serveDesktopFeed(
  pathname: string,
  env: UpdatesEnv,
): Promise<Response> {
  const channel = FEED.exec(pathname)?.[1] as Channel | undefined;
  if (!channel) {
    return new Response("Not a desktop feed", { status: 404 });
  }
  const repo = env.ARGUS_GITHUB_REPO || "DouweBos/Argus";
  const token = env.ARGUS_GITHUB_RELEASE_TOKEN;
  try {
    const release = await newestOnChannel(
      repo,
      token,
      channel,
      (r) => feedAsset(r) !== undefined,
    );
    const asset = release && feedAsset(release);
    if (!asset) {
      return new Response(`No desktop release on the ${channel} channel`, {
        status: 404,
      });
    }
    const res = await streamAsset(asset, token, `desktop-${channel}.json`);
    if (res.ok) {
      res.headers.set("content-type", "application/json; charset=utf-8");
      res.headers.delete("content-disposition");
      res.headers.set("cache-control", "public, max-age=60");
    }

    return res;
  } catch (err) {
    if (err instanceof Response) {
      return err;
    }
    const message = err instanceof Error ? err.message : String(err);

    return new Response(`Argus desktop updates error: ${message}`, {
      status: 500,
    });
  }
}
