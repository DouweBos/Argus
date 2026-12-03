#!/usr/bin/env node
// Builds a workspace package to `dist/`: an ESM bundle per entry (esbuild) plus
// `.d.ts` files (tsc). Run from the package dir: `node ../../scripts/build-package.mjs`.
// Workspace consumers keep importing `src/` through `exports`; `publishConfig`
// points a packed copy at `dist/`.
import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const pkgDir = process.cwd();
const pkg = JSON.parse(
  fs.readFileSync(path.join(pkgDir, "package.json"), "utf-8"),
);
const exportsMap = pkg.publishConfig?.exports;
if (!exportsMap) {
  throw new Error(`${pkg.name}: publishConfig.exports is required`);
}

// Map each dist entry back to its source through the workspace `exports`.
const entryPoints = {};
for (const [subpath, target] of Object.entries(exportsMap)) {
  const out =
    typeof target === "string" ? target : (target.import ?? target.default);
  const src = pkg.exports[subpath];
  if (!out?.endsWith(".js") || typeof src !== "string") {
    continue;
  }
  entryPoints[out.replace(/^\.\/dist\//, "").replace(/\.js$/, "")] = src;
}

fs.rmSync(path.join(pkgDir, "dist"), { recursive: true, force: true });

const browser = pkg.argusBuild?.platform === "browser";
await esbuild.build({
  entryPoints,
  outdir: "dist",
  bundle: true,
  splitting: true,
  format: "esm",
  platform: browser ? "browser" : "node",
  target: browser ? "es2022" : "node20",
  packages: "external",
  sourcemap: true,
  jsx: "automatic",
  loader: {
    ".module.css": "local-css",
    ".woff2": "file",
    ".woff": "file",
    ".ttf": "file",
    ".svg": "file",
    ".png": "file",
  },
  logLevel: "warning",
});

// Declarations only for shipped sources: tests may lean on types the package does not.
const tsconfig = path.join(pkgDir, "tsconfig.dist.json");
fs.writeFileSync(
  tsconfig,
  JSON.stringify({
    extends: fs.existsSync(path.join(pkgDir, "tsconfig.build.json"))
      ? "./tsconfig.build.json"
      : "./tsconfig.json",
    compilerOptions: {
      noEmit: false,
      declaration: true,
      emitDeclarationOnly: true,
      outDir: "dist",
      rootDir: "src",
    },
    include: ["src"],
    exclude: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "src/**/*.stories.tsx",
      "src/**/*.typetest.ts",
    ],
  }),
);
try {
  execFileSync(
    path.join(pkgDir, "../../node_modules/.bin/tsc"),
    ["-p", tsconfig],
    {
      stdio: "inherit",
    },
  );
} finally {
  fs.rmSync(tsconfig);
}

process.stdout.write(`${pkg.name}: built dist/\n`);
