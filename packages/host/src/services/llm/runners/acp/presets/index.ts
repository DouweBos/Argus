import type { AcpPreset } from "../preset";
import { ANTIGRAVITY_PRESET } from "./antigravity";
import { COPILOT_PRESET } from "./copilot";
import { CURSOR_PRESET } from "./cursor";
import { DEEPSEEK_PRESET } from "./deepseek";
import { DROID_PRESET } from "./droid";
import { FX_PRESET } from "./fx";
import { GEMINI_PRESET } from "./gemini";
import { GOOSE_PRESET } from "./goose";
import { GROK_PRESET } from "./grok";
import { KIMI_PRESET } from "./kimi";
import { KIRO_PRESET } from "./kiro";
import { MIMO_PRESET } from "./mimo";
import { OPENCODE_PRESET } from "./opencode";
import { QWEN_PRESET } from "./qwen";

/** Every built-in ACP agent, in picker order. */
export const ACP_PRESETS: AcpPreset[] = [
  GEMINI_PRESET,
  ANTIGRAVITY_PRESET,
  KIRO_PRESET,
  OPENCODE_PRESET,
  CURSOR_PRESET,
  GROK_PRESET,
  FX_PRESET,
  COPILOT_PRESET,
  QWEN_PRESET,
  KIMI_PRESET,
  GOOSE_PRESET,
  DROID_PRESET,
  DEEPSEEK_PRESET,
  MIMO_PRESET,
];
