import type { AcpPreset } from "../preset";

export const GOOSE_INSTALL =
  "curl -fsSL https://github.com/block/goose/releases/download/stable/download_cli.sh | CONFIGURE=false bash";

export const GOOSE_PRESET: AcpPreset = {
  id: "goose",
  displayName: "Goose",
  bins: ["goose"],
  args: ["acp"],
  installHint: `Install it with \`${GOOSE_INSTALL}\`.`,
  loginHint:
    "Run `goose configure` in a terminal to pick a provider and model.",
  installCommand: GOOSE_INSTALL,
  loginCommand: "goose configure",
  // Goose defaults to `auto`, which approves everything, and some providers can't
  // switch after start; begin in `approve` so it asks and Argus's mode decides.
  env: { GOOSE_MODE: "approve" },
  modeIds: {
    ask: "approve",
    review: "approve",
    auto: "approve",
    trusted: "auto",
  },
};
