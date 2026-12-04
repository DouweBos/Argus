/// <reference types="vite/client" />

/** The Argus version this bundle shipped with (root `package.json`). */
declare const __ARGUS_VERSION__: string;

/** Production releases at build time: the landing's cadence line (hosted build only). */
declare const __ARGUS_CADENCE__: import("./changelog/releases").ReleaseCadence;
/** Every production release, for the pre-rendered changelog (docs build only). */
declare const __ARGUS_RELEASES__: import("./changelog/releases").Release[];

interface ImportMetaEnv {
  /** PostHog project key; without one the client sends nothing. */
  readonly VITE_POSTHOG_KEY?: string;
  readonly VITE_POSTHOG_HOST?: string;
  /** The account service, when the app isn't served next to it. */
  readonly VITE_ARGUS_ACCOUNT_URL?: string;
}

declare module "*.module.css" {
  const classes: Record<string, string>;
  export default classes;
}
