# Runner marks

Official, monochrome (`currentColor`) marks for the built-in runners, kept
verbatim. `pnpm gen:runner-marks` turns them into the path data the host sends
(`marks.generated.ts`) and the gallery fixtures. A file is named after the
runner id it belongs to; a runner with no file gets a generic glyph.

Never draw or redraw a vendor's logo: add only a mark the vendor publishes.

| File              | Source                                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `claude-code.svg` | ACP Registry, `claude-acp/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/claude-acp/icon.svg                                                                |
| `codex.svg`       | ACP Registry, `codex-acp/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/codex-acp/icon.svg                                                                  |
| `gemini.svg`      | ACP Registry, `gemini/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/gemini/icon.svg                                                                        |
| `antigravity.svg` | ACP Registry, `antigravity-acp/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/antigravity-acp/icon.svg                                                      |
| `kiro.svg`        | ACP Registry, `kiro/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/kiro/icon.svg                                                                            |
| `opencode.svg`    | ACP Registry, `opencode/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/opencode/icon.svg                                                                    |
| `cursor.svg`      | ACP Registry, `cursor/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/cursor/icon.svg                                                                        |
| `grok.svg`        | ACP Registry, `grok-build/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/grok-build/icon.svg                                                                |
| `copilot.svg`     | ACP Registry, `github-copilot-cli/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/github-copilot-cli/icon.svg                                                |
| `qwen.svg`        | ACP Registry, `qwen-code/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/qwen-code/icon.svg                                                                  |
| `kimi.svg`        | ACP Registry, `kimi-code/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/kimi-code/icon.svg                                                                  |
| `goose.svg`       | ACP Registry, `goose/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/goose/icon.svg                                                                          |
| `droid.svg`       | ACP Registry, `factory-droid/icon.svg` — https://github.com/agentclientprotocol/registry/blob/1a1627127369eb62737c437fac9478c932092e39/factory-droid/icon.svg                                                          |
| `deepseek.svg`    | DeepSeek Harness repo, `website/public/favicon.svg` — https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/website/public/favicon.svg (brand blue fill; tinted like the rest) |

No official vector mark was found for **fx** (`vercel-labs/fx` ships only a
PNG favicon) or **MiMo Code** (mimo.xiaomi.com serves a PNG logo), so both
use the generic glyph.
