import type { AcpPreset } from "../preset";

export const MIMO_PRESET: AcpPreset = {
  id: "mimo",
  displayName: "MiMo Code",
  bins: ["mimo"],
  args: ["acp"],
  installHint:
    "Install it with `curl -fsSL https://mimo.xiaomi.com/install | bash`.",
  loginHint: "Run `mimo auth login` in a terminal to sign in.",
  installCommand: "curl -fsSL https://mimo.xiaomi.com/install | bash",
  loginCommand: "mimo auth login",
  logoutCommand: "mimo auth logout",
  // An OpenCode fork: "always allow" grants are kept project-wide.
  noAlwaysAllow: true,
};
