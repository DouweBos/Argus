import type { AcpPreset } from "../preset";

export const COPILOT_PRESET: AcpPreset = {
  id: "copilot",
  displayName: "GitHub Copilot",
  bins: ["copilot"],
  args: ["--acp"],
  installHint: "Install it with `npm install -g @github/copilot`.",
  loginHint: "Run `copilot login` in a terminal to sign in.",
  installCommand: "npm install -g @github/copilot",
  loginCommand: "copilot login",
  // Copilot treats an unnamed client as automation and denies what it would ask about.
  clientMeta: { "github.com/copilot": { interactive: true } },
  // "Don't ask again" is saved per repository.
  noAlwaysAllow: true,
};
