/**
 * The web client's Content-Security-Policy, shared by the hosted origin's
 * worker and the gateway that serves the network bundle, so the two can't
 * drift. Each passes the sources only it needs.
 */
export interface WebCspSources {
  script: string[];
  img: string[];
  connect: string[];
  frame: string[];
  /** Hosted only: the network bundle is served over plain http on a LAN. */
  upgradeInsecure: boolean;
}

function directive(name: string, base: string[], extra: string[]): string {
  return [name, ...base, ...extra].join(" ");
}

export function webClientCsp(s: WebCspSources): string {
  return [
    "default-src 'self'",
    directive("script-src", ["'self'"], s.script),
    // Clerk injects its component styles at runtime.
    "style-src 'self' 'unsafe-inline'",
    directive("img-src", ["'self'", "data:", "blob:"], s.img),
    "font-src 'self' data:",
    directive("connect-src", ["'self'"], s.connect),
    s.frame.length > 0
      ? directive("frame-src", [], s.frame)
      : "frame-src 'none'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(s.upgradeInsecure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** Sent beside the policy on every page. */
export const WEB_CLIENT_HEADERS: Readonly<Record<string, string>> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
};
