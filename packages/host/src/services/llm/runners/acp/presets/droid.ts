import type { AcpPreset } from "../preset";

export const DROID_PRESET: AcpPreset = {
  id: "droid",
  displayName: "Factory Droid",
  bins: ["droid"],
  args: ["exec", "--output-format", "acp"],
  installHint: "Install it with `curl -fsSL https://app.factory.ai/cli | sh`.",
  loginHint:
    "Run `droid` in a terminal once to sign in, or set `FACTORY_API_KEY`.",
  installCommand: "curl -fsSL https://app.factory.ai/cli | sh",
  loginCommand: "droid",
  authMethodId: () => (process.env.FACTORY_API_KEY ? "factory-api-key" : ""),
  // `normal` only auto-approves reads, so Argus's mode decides; its plan mode is `spec`.
  modeIds: {
    ask: "normal",
    review: "normal",
    auto: "normal",
    trusted: "auto-high",
    plan: "spec",
  },
  // No self-update while a session runs.
  env: { DROID_DISABLE_AUTO_UPDATE: "true" },
};
