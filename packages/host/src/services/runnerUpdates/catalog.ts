import { ACP_PRESETS } from "../llm/runners/acp/presets";

/** A built-in runner whose CLI Argus can version-check. */
export interface UpdatableRunner {
  id: string;
  displayName: string;
  bin: string;
  /** Its npm package, when it ships on npm. */
  npmPackage: string | null;
  /** Has its own updater (`claude update`) for a native install. */
  selfUpdates: boolean;
}

const NPM_INSTALL = /^npm install -g (\S+)$/;

/** Claude Code and Codex, then every ACP agent; Homebrew installs work for any of them. */
export function updatableRunners(): UpdatableRunner[] {
  return [
    {
      id: "claude-code",
      displayName: "Claude Code",
      bin: "claude",
      npmPackage: "@anthropic-ai/claude-code",
      selfUpdates: true,
    },
    {
      id: "codex",
      displayName: "Codex",
      bin: "codex",
      npmPackage: "@openai/codex",
      selfUpdates: false,
    },
    ...ACP_PRESETS.flatMap((p): UpdatableRunner[] => {
      const bin = p.bins[0];
      if (!bin) {
        return [];
      }

      return [
        {
          id: p.id,
          displayName: p.displayName,
          bin,
          npmPackage: NPM_INSTALL.exec(p.installCommand ?? "")?.[1] ?? null,
          selfUpdates: false,
        },
      ];
    }),
  ];
}
