import { RUNNER_MARKS } from "@argus/remote-protocol/runnerMarks";
import type { Meta, StoryObj } from "@storybook/react";
import { RunnerIcon } from "./RunnerIcon";

const meta: Meta<typeof RunnerIcon> = {
  title: "Primitives/RunnerIcon",
  component: RunnerIcon,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof RunnerIcon>;

const RUNNERS: [string, string][] = [
  ["claude-code", "Claude Code"],
  ["codex", "Codex"],
  ["gemini", "Gemini CLI"],
  ["antigravity", "Antigravity"],
  ["kiro", "Kiro"],
  ["opencode", "OpenCode"],
  ["cursor", "Cursor"],
  ["grok", "Grok Build"],
  ["fx", "fx"],
  ["copilot", "GitHub Copilot"],
  ["qwen", "Qwen Code"],
  ["kimi", "Kimi Code"],
  ["goose", "Goose"],
  ["droid", "Factory Droid"],
  ["deepseek", "DeepSeek Harness"],
  ["mimo", "MiMo Code"],
  ["custom:vibe", "A custom ACP agent"],
];

/** Every built-in runner; ones without an official mark show the generic glyph. Flip the theme toolbar for light. */
export const AllRunners: Story = {
  render: () => (
    <ul
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(2, minmax(180px, 1fr))",
        gap: "8px 24px",
        margin: 0,
        padding: 0,
        listStyle: "none",
        color: "var(--text-primary)",
        fontSize: "var(--font-size-sm)",
      }}
    >
      {RUNNERS.map(([id, name]) => (
        <li key={id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <RunnerIcon icon={RUNNER_MARKS[id]} size={16} />
          <span>{name}</span>
        </li>
      ))}
    </ul>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        color: "var(--text-primary)",
      }}
    >
      {[12, 14, 16, 24, 32].map((size) => (
        <RunnerIcon key={size} icon={RUNNER_MARKS["claude-code"]} size={size} />
      ))}
    </div>
  ),
};

export const Generic: Story = {
  args: { icon: null, size: 24, label: "Custom agent" },
};
