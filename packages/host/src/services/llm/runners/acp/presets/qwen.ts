import type { AcpPreset } from "../preset";

export const QWEN_PRESET: AcpPreset = {
  id: "qwen",
  displayName: "Qwen Code",
  bins: ["qwen"],
  args: ["--acp"],
  installHint: "Install it with `npm install -g @qwen-code/qwen-code`.",
  loginHint:
    "Run `qwen` in a terminal and sign in with `/auth`, or set `OPENAI_API_KEY`.",
  installCommand: "npm install -g @qwen-code/qwen-code",
  loginCommand: "qwen",
  authMethodId: () => (process.env.OPENAI_API_KEY ? "openai" : ""),
  // `default` asks, so Argus's mode decides; trusted approves everything.
  modeIds: {
    ask: "default",
    review: "default",
    auto: "default",
    trusted: "yolo",
  },
  // Qwen offers "always allow" for the project or the user.
  noAlwaysAllow: true,
};
