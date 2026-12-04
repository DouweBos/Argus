import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { releaseCadence } from "./src/changelog/releases";
import { repoReleases, webDefines } from "./vite.shared";

/** Where the app lives; assets stay at the root, so this is the router's base, not Vite's. */
const APP_BASE = "/app/";
const PAGES = ["index.html", "app/index.html"];

/**
 * Subresource Integrity on each page's entry script and stylesheet. Same-origin,
 * so it mainly pins the HTML to the exact bundle it shipped with; chunks
 * loaded by `import()` can't carry it.
 */
function subresourceIntegrity(): Plugin {
  return {
    name: "argus-sri",
    apply: "build",
    // After every file is on disk: vite still rewrites chunks during generateBundle.
    writeBundle(options) {
      const outDir = options.dir!;
      for (const page of PAGES) {
        const htmlPath = join(outDir, page);
        const html = readFileSync(htmlPath, "utf8").replace(
          /(<(?:script|link)\b[^>]*?(?:src|href)=")(\/assets\/[^"]+)(")/g,
          (_tag: string, start: string, url: string, end: string) => {
            const bytes = readFileSync(join(outDir, url.slice(1)));
            const digest = createHash("sha384").update(bytes).digest("base64");

            return `${start}${url}${end} integrity="sha384-${digest}"`;
          },
        );
        writeFileSync(htmlPath, html);
      }
    },
  };
}

/**
 * The hosted build, served at https://argus.houwert.dev (`pnpm deploy:web`,
 * see wrangler.jsonc). Same components as the LAN build; only the entry
 * differs: it signs in with the Argus account and dials computers over their
 * managed tunnels instead of pairing with its own origin.
 */
export default defineConfig({
  root: resolve(__dirname, "hosted"),
  base: "/",
  plugins: [react(), subresourceIntegrity()],
  define: {
    ...webDefines(),
    __ARGUS_CADENCE__: JSON.stringify(releaseCadence(repoReleases(), new Date())),
    "import.meta.env.BASE_URL": JSON.stringify(APP_BASE),
    // The account service stays on houwert.dev; this origin only holds the app and its keys.
    "import.meta.env.VITE_ARGUS_ACCOUNT_URL": JSON.stringify(
      process.env.VITE_ARGUS_ACCOUNT_URL ??
        "https://houwert.dev/argus/account/v1",
    ),
  },
  // Not the LAN build's public/: its service worker is for Web Push, which the hosted client doesn't use.
  publicDir: resolve(__dirname, "hosted/public"),
  build: {
    outDir: resolve(__dirname, "dist-hosted"),
    emptyOutDir: true,
    // Inlined assets would need `data:` in more CSP directives than images and fonts.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: Object.fromEntries(
        PAGES.map((page) => [
          page.replace(/\/?index\.html$/, "") || "landing",
          resolve(__dirname, "hosted", page),
        ]),
      ),
    },
  },
});
