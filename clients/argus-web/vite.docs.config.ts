import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { repoReleases, webDefines } from "./vite.shared";

/**
 * argus.houwert.dev/docs, pre-rendered: an SSR bundle of `src/docs/render.tsx`
 * plus the stylesheet for exactly the markup it renders, which
 * `scripts/build-docs.mjs` runs and folds into `dist-hosted`.
 */
export default defineConfig({
  plugins: [react()],
  define: {
    ...webDefines(),
    __ARGUS_RELEASES__: JSON.stringify(repoReleases()),
  },
  ssr: { noExternal: true },
  build: {
    ssr: resolve(__dirname, "src/docs/render.tsx"),
    outDir: resolve(__dirname, "dist-docs"),
    emptyOutDir: true,
    ssrEmitAssets: true,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rollupOptions: { output: { entryFileNames: "render.js" } },
  },
});
