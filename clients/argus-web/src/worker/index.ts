/**
 * The Worker in front of argus.houwert.dev's static assets: the landing page
 * at `/`, the docs under `/docs/`, the app under `/app/` (its deep links fall
 * back to its page) and the security headers on every page; `/updates/*` is
 * the release and update-feed proxy.
 */

import { type HeadersEnv, withAppHeaders } from "./headers";
import { isDesktopFeed, serveDesktopFeed } from "./desktopUpdates";
import { serveUpdate, UPDATES_BASE, type UpdatesEnv } from "./updates";

interface Env extends HeadersEnv, UpdatesEnv {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

const APP_BASE = "/app/";

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 404 || !url.pathname.startsWith(APP_BASE)) {
    return res;
  }

  // A screen's path (`/app/sessions/…`) is the app's page, routed client-side.
  return env.ASSETS.fetch(new Request(new URL(APP_BASE, url), request));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    // Feeds and downloads for the apps' updaters: no page headers, their own caching.
    if (pathname.startsWith(UPDATES_BASE)) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }

      return isDesktopFeed(pathname)
        ? serveDesktopFeed(pathname, env)
        : serveUpdate(pathname, env);
    }
    const res = await route(request, env);

    return withAppHeaders(res, env, pathname);
  },
};
