#!/usr/bin/env node
/**
 * Pre-renders Argus's docs/ into dist-hosted/docs (one HTML file per page in
 * docs/marketing-manifest.json) and lists them in the sitemap. Runs after the
 * hosted build and `vite build --config vite.docs.config.ts`.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = resolve(root, "../../docs");
const ssrDir = join(root, "dist-docs");
const outDir = join(root, "dist-hosted");

const sri = (bytes) =>
  `sha384-${createHash("sha384").update(bytes).digest("base64")}`;

const cssName = readdirSync(join(ssrDir, "assets")).find((f) =>
  f.endsWith(".css"),
);
if (!cssName) {
  throw new Error("vite.docs.config.ts emitted no stylesheet");
}
const css = readFileSync(join(ssrDir, "assets", cssName));
copyFileSync(join(ssrDir, "assets", cssName), join(outDir, "assets", cssName));
const theme = readFileSync(join(outDir, "docs-theme.js"));

const { renderDocs } = await import(
  pathToFileURL(join(ssrDir, "render.js")).href
);
const manifest = JSON.parse(
  readFileSync(join(docsDir, "marketing-manifest.json"), "utf8"),
);
const pages = renderDocs(
  manifest,
  (file) => readFileSync(join(docsDir, file), "utf8"),
  {
    css: { href: `/assets/${cssName}`, integrity: sri(css) },
    theme: { href: "/docs-theme.js", integrity: sri(theme) },
  },
);

for (const page of pages) {
  const target = join(outDir, page.file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, page.html);
}

const urls = ["https://argus.houwert.dev/", ...pages.map((p) => p.url)];
writeFileSync(
  join(outDir, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u}</loc>\n  </url>`).join("\n")}
</urlset>
`,
);
console.log(`[build-docs] ${pages.length} pages, ${urls.length} sitemap urls`);
