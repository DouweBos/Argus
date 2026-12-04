/**
 * Headers for argus.houwert.dev. The app holds a device key, so the policy is
 * strict: scripts from this origin, the Clerk frontend API and Cloudflare
 * Turnstile (Clerk's bot check); sockets only to the account service,
 * Clerk, PostHog and computers' managed tunnels.
 */

export interface HeadersEnv {
  /** Clerk's frontend API, e.g. `https://clerk.houwert.dev`. */
  CLERK_FRONTEND_API: string;
  /** Origin of the account service. */
  ACCOUNT_ORIGIN: string;
  /** The zone tunnel hostnames live under. */
  TUNNEL_DOMAIN: string;
  POSTHOG_HOST: string;
}

const TURNSTILE = "https://challenges.cloudflare.com";
const CLERK_IMAGES = "https://img.clerk.com";

export function appCsp(env: HeadersEnv): string {
  const clerk = env.CLERK_FRONTEND_API;

  return [
    "default-src 'self'",
    `script-src 'self' ${clerk} ${TURNSTILE}`,
    // Clerk injects its component styles at runtime.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${CLERK_IMAGES}`,
    "font-src 'self' data:",
    `connect-src 'self' ${env.ACCOUNT_ORIGIN} ${clerk} ${env.POSTHOG_HOST} wss://*.${env.TUNNEL_DOMAIN}`,
    `frame-src ${TURNSTILE}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

/** Every response: the CSP, plus no framing, sniffing or referrers. */
export function withAppHeaders(
  res: Response,
  env: HeadersEnv,
  pathname: string,
): Response {
  const out = new Response(res.body, res);
  out.headers.set("content-security-policy", appCsp(env));
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("x-frame-options", "DENY");
  out.headers.set("referrer-policy", "no-referrer");
  out.headers.set("cross-origin-opener-policy", "same-origin");
  out.headers.set(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );
  // The app's pages are per-user and behind sign-in; only the landing page belongs in search results.
  if (pathname === "/app" || pathname.startsWith("/app/")) {
    out.headers.set("x-robots-tag", "noindex");
  }
  // Hashed asset names never change; the pages that name them always revalidate.
  out.headers.set(
    "cache-control",
    pathname.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
  );

  return out;
}
