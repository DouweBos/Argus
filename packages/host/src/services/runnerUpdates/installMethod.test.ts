import { describe, expect, it } from "vitest";
import { type DetectInput, detectInstallMethod } from "./installMethod";

const CLAUDE = "@anthropic-ai/claude-code";

function detect(
  over: Partial<DetectInput> & Pick<DetectInput, "binPath" | "realPath">,
  existing: string[] = [],
) {
  return detectInstallMethod({
    npmPackage: CLAUDE,
    selfUpdates: true,
    home: "/Users/me",
    platform: "darwin",
    exists: (p) => existing.includes(p),
    ...over,
  });
}

describe("detectInstallMethod", () => {
  it("spots the native installer's versioned binary", () => {
    expect(
      detect({
        binPath: "/Users/me/.local/bin/claude",
        realPath: "/Users/me/.local/share/claude/versions/2.1.333",
      }),
    ).toMatchObject({ method: "native" });
  });

  it("spots the old local install", () => {
    expect(
      detect({
        binPath: "/Users/me/.claude/local/claude",
        realPath:
          "/Users/me/.claude/local/node_modules/@anthropic-ai/claude-code/cli.js",
      }),
    ).toMatchObject({ method: "native" });
  });

  it("never calls a runner without its own updater native", () => {
    expect(
      detect({
        binPath: "/Users/me/.local/bin/codex",
        realPath: "/Users/me/.local/bin/codex",
        npmPackage: "@openai/codex",
        selfUpdates: false,
      }),
    ).toBeNull();
  });

  it("reads a Homebrew cask and the brew beside it", () => {
    expect(
      detect(
        {
          binPath: "/opt/homebrew/bin/claude",
          realPath: "/opt/homebrew/Caskroom/claude-code/2.1.333/claude",
        },
        ["/opt/homebrew/bin/brew"],
      ),
    ).toEqual({
      method: "homebrew",
      pkg: "claude-code",
      cask: true,
      manager: "/opt/homebrew/bin/brew",
    });
  });

  it("reads a Homebrew formula on Linux", () => {
    expect(
      detect({
        binPath: "/home/linuxbrew/.linuxbrew/bin/gemini",
        realPath:
          "/home/linuxbrew/.linuxbrew/Cellar/gemini-cli/0.9.0/libexec/bin/gemini",
        npmPackage: "@google/gemini-cli",
        selfUpdates: false,
        platform: "linux",
      }),
    ).toEqual({
      method: "homebrew",
      pkg: "gemini-cli",
      cask: false,
      manager: null,
    });
  });

  it("reads an npm global install and the npm in its prefix", () => {
    expect(
      detect(
        {
          binPath: "/Users/me/.nvm/versions/node/v24.1.0/bin/codex",
          realPath:
            "/Users/me/.nvm/versions/node/v24.1.0/lib/node_modules/@openai/codex/bin/codex.js",
          npmPackage: "@openai/codex",
          selfUpdates: false,
        },
        ["/Users/me/.nvm/versions/node/v24.1.0/bin/npm"],
      ),
    ).toEqual({
      method: "npm",
      pkg: "@openai/codex",
      cask: false,
      manager: "/Users/me/.nvm/versions/node/v24.1.0/bin/npm",
    });
  });

  it("prefers npm over native for an npm-installed Claude Code", () => {
    expect(
      detect({
        binPath: "/usr/local/bin/claude",
        realPath:
          "/usr/local/lib/node_modules/@anthropic-ai/claude-code/cli.js",
      }),
    ).toMatchObject({ method: "npm", pkg: CLAUDE });
  });

  it("tells pnpm and bun globals apart from npm", () => {
    expect(
      detect({
        binPath: "/Users/me/Library/pnpm/codex",
        realPath:
          "/Users/me/Library/pnpm/global/5/.pnpm/@openai+codex@0.46.0/node_modules/@openai/codex/bin/codex.js",
        npmPackage: "@openai/codex",
        selfUpdates: false,
      }),
    ).toMatchObject({ method: "pnpm" });
    expect(
      detect(
        {
          binPath: "/Users/me/.bun/bin/codex",
          realPath:
            "/Users/me/.bun/install/global/node_modules/@openai/codex/bin/codex.js",
          npmPackage: "@openai/codex",
          selfUpdates: false,
        },
        ["/Users/me/.bun/bin/bun"],
      ),
    ).toMatchObject({ method: "bun", manager: "/Users/me/.bun/bin/bun" });
  });

  it("follows npm's Windows shim to its node_modules", () => {
    const dir = "C:\\Users\\me\\AppData\\Roaming\\npm";
    expect(
      detect(
        {
          binPath: `${dir}\\codex.cmd`,
          realPath: `${dir}\\codex.cmd`,
          npmPackage: "@openai/codex",
          selfUpdates: false,
          home: "C:\\Users\\me",
          platform: "win32",
        },
        [`${dir}\\node_modules\\@openai\\codex`, `${dir}\\npm.cmd`],
      ),
    ).toEqual({
      method: "npm",
      pkg: "@openai/codex",
      cask: false,
      manager: `${dir}\\npm.cmd`,
    });
  });

  it("spots the native installer on Windows", () => {
    expect(
      detect({
        binPath: "C:\\Users\\me\\.local\\bin\\claude.exe",
        realPath: "C:\\Users\\me\\.local\\bin\\claude.exe",
        home: "C:\\Users\\me",
        platform: "win32",
      }),
    ).toMatchObject({ method: "native" });
  });

  it("gives up on an install it can't place", () => {
    expect(
      detect({
        binPath: "/opt/tools/claude",
        realPath: "/opt/tools/claude",
      }),
    ).toBeNull();
  });
});
