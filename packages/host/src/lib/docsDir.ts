import path from "node:path";
import { hostPlatform } from "@argus/host/platform";
import { checkoutRoot } from "./checkoutRoot";

/** Argus's own docs: bundled with a packaged host, the repo's `docs/` otherwise. */
export function docsDir(): string {
  return hostPlatform().isPackaged()
    ? path.join(hostPlatform().resourcesPath(), "docs")
    : path.join(checkoutRoot(), "docs");
}
