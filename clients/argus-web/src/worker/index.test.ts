import { describe, expect, it } from "vitest";
import worker from "./index";

const files: Record<string, string> = {
  "/": "<landing>",
  "/app/": "<app>",
  "/assets/index-abc.js": "js",
  "/robots.txt": "User-agent: *",
};

const env = {
  CLERK_FRONTEND_API: "https://clerk.example.dev",
  ACCOUNT_ORIGIN: "https://houwert.dev",
  TUNNEL_DOMAIN: "houwert.dev",
  POSTHOG_HOST: "https://eu.i.posthog.com",
  ASSETS: {
    fetch: async (input: Request | string) => {
      const { pathname } = new URL(typeof input === "string" ? input : input.url);
      const body = files[pathname];

      return new Response(body ?? "not found", { status: body ? 200 : 404 });
    },
  },
};

const get = (path: string) =>
  worker.fetch(new Request(`https://argus.houwert.dev${path}`), env);

describe("argus.houwert.dev worker", () => {
  it("serves the app's page for a deep link", async () => {
    const res = await get("/app/sessions/a/agents/b?host=h");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<app>");
    expect(res.headers.get("cache-control")).toBe("no-cache");
  });

  it("serves the landing page at the root", async () => {
    expect(await (await get("/")).text()).toBe("<landing>");
  });

  it("keeps the app out of search results", async () => {
    expect((await get("/app/")).headers.get("x-robots-tag")).toBe("noindex");
    expect((await get("/app/sessions/a")).headers.get("x-robots-tag")).toBe(
      "noindex",
    );
  });

  it("lets the landing page and robots.txt be indexed", async () => {
    expect((await get("/")).headers.get("x-robots-tag")).toBeNull();
    expect((await get("/robots.txt")).headers.get("x-robots-tag")).toBeNull();
  });

  it("caches hashed assets for good", async () => {
    const res = await get("/assets/index-abc.js");
    expect(res.headers.get("cache-control")).toContain("immutable");
  });

  it("leaves a missing asset outside the app a 404", async () => {
    expect((await get("/assets/gone.js")).status).toBe(404);
  });

  it("locks the page down", async () => {
    const res = await get("/app/");
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toContain("script-src 'self' https://clerk.example.dev https://challenges.cloudflare.com");
    expect(csp).toContain("connect-src 'self' https://houwert.dev https://clerk.example.dev https://eu.i.posthog.com wss://*.houwert.dev");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("argus.houwert.dev updates", () => {
  it("leaves the update proxy's responses without page headers", async () => {
    const res = await get("/updates/");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-security-policy")).toBeNull();
  });

  it("refuses anything but GET and HEAD", async () => {
    const res = await worker.fetch(
      new Request("https://argus.houwert.dev/updates/latest-mac.yml", {
        method: "POST",
      }),
      env,
    );
    expect(res.status).toBe(405);
  });
});
