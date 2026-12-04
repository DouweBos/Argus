/**
 * The Worker in front of argus.houwert.dev's static assets: the app's
 * deep links fall back to its page, and every response gets the security
 * headers.
 */

import { type HeadersEnv, withAppHeaders } from "./headers";

interface Env extends HeadersEnv {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

export const APP_BASE = "/app/";

export async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/") {
    return Response.redirect(new URL(APP_BASE, url).toString(), 302);
  }
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 404 || !url.pathname.startsWith(APP_BASE)) {
    return res;
  }

  // A screen's path (`/app/sessions/…`) is the app's page, routed client-side.
  return env.ASSETS.fetch(new Request(new URL(APP_BASE, url), request));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const res = await route(request, env);

    return withAppHeaders(res, env, new URL(request.url).pathname);
  },
};
