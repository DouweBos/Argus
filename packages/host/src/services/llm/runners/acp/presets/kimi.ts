import type { AcpPreset } from "../preset";

export const KIMI_PRESET: AcpPreset = {
  id: "kimi",
  displayName: "Kimi Code",
  bins: ["kimi"],
  args: ["acp"],
  installHint:
    "Install it with `curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash`.",
  loginHint: "Run `kimi login` in a terminal to sign in.",
  installCommand:
    "curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash",
  loginCommand: "kimi login",
  // `default` asks, so Argus's mode decides; trusted runs unattended.
  modeIds: {
    ask: "default",
    review: "default",
    auto: "default",
    trusted: "auto",
  },
};
