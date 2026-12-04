import type { AcpPreset } from "../preset";

export const DEEPSEEK_PRESET: AcpPreset = {
  id: "deepseek",
  displayName: "DeepSeek Harness",
  bins: ["dsh"],
  args: ["--profile", "acp"],
  installHint: "Install it with `npm install -g @deepseek-ai/dsh`.",
  loginHint:
    "Set `DEEPSEEK_API_KEY`, or run `dsh web` and add your key in its settings.",
  installCommand: "npm install -g @deepseek-ai/dsh",
  loginCommand: "dsh web",
};
