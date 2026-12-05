/**
 * The ACP Registry's `registry.json`, parsed leniently: an agent with a field
 * we can't read is dropped rather than failing the whole list.
 */

export const ACP_REGISTRY_URL =
  "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";

export type RegistryDistributionKind = "binary" | "npx" | "uvx";

export interface RegistryPackage {
  /** Package spec with its version, e.g. `@google/gemini-cli@0.72.0`. */
  package: string;
  args: string[];
  env: Record<string, string>;
}

export interface RegistryBinary {
  archive: string;
  /** Path of the executable inside the archive, e.g. `./bin/devin`. */
  cmd: string;
  args: string[];
  env: Record<string, string>;
  sha256: string | null;
}

export interface RegistryAgent {
  id: string;
  name: string;
  version: string;
  description: string;
  repository: string | null;
  website: string | null;
  authors: string[];
  license: string | null;
  licenseUrl: string | null;
  icon: string | null;
  npx: RegistryPackage | null;
  uvx: RegistryPackage | null;
  /** Keyed by platform, e.g. `darwin-aarch64`. */
  binary: Record<string, RegistryBinary>;
}

/** Registry agents Argus already ships a preset for, by registry id. */
export const BUILT_IN_BY_REGISTRY_ID: Record<string, string> = {
  "antigravity-acp": "antigravity",
  cursor: "cursor",
  "factory-droid": "droid",
  gemini: "gemini",
  "github-copilot-cli": "copilot",
  goose: "goose",
  "grok-build": "grok",
  kimi: "kimi",
  "kimi-code": "kimi",
  kiro: "kiro",
  opencode: "opencode",
  "opencode-v2": "opencode",
  "qwen-code": "qwen",
};

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export function parseRegistry(raw: unknown): RegistryAgent[] {
  const agents = (raw as { agents?: unknown } | null)?.agents;
  if (!Array.isArray(agents)) {
    throw "The ACP Registry returned an unreadable list";
  }

  return agents.map(parseAgent).filter((a): a is RegistryAgent => a !== null);
}

function parseAgent(raw: unknown): RegistryAgent | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const a = raw as Record<string, unknown>;
  const id = str(a.id);
  const version = str(a.version);
  // The id and version become path segments under $ARGUS_HOME/tools.
  if (
    !id ||
    !ID_PATTERN.test(id) ||
    !version ||
    !VERSION_PATTERN.test(version)
  ) {
    return null;
  }
  const dist = (a.distribution ?? {}) as Record<string, unknown>;
  const binary: Record<string, RegistryBinary> = {};
  for (const [platform, entry] of Object.entries(
    (dist.binary ?? {}) as Record<string, unknown>,
  )) {
    const parsed = parseBinary(entry);
    if (parsed) {
      binary[platform] = parsed;
    }
  }
  const npx = parsePackage(dist.npx);
  const uvx = parsePackage(dist.uvx);
  if (!npx && !uvx && Object.keys(binary).length === 0) {
    return null;
  }

  return {
    id,
    name: str(a.name) ?? id,
    version,
    description: str(a.description) ?? "",
    repository: httpUrl(a.repository),
    website: httpUrl(a.website),
    authors: Array.isArray(a.authors)
      ? a.authors.filter((x): x is string => typeof x === "string")
      : [],
    license: str(a.license),
    licenseUrl: httpUrl(a.license_url),
    icon: httpUrl(a.icon),
    npx,
    uvx,
    binary,
  };
}

function parsePackage(raw: unknown): RegistryPackage | null {
  const p = (raw ?? null) as Record<string, unknown> | null;
  const pkg = p ? str(p.package) : null;
  // Never let a package spec pass as a flag to npx/uvx.
  if (!p || !pkg || pkg.startsWith("-")) {
    return null;
  }

  return { package: pkg, args: strings(p.args), env: envOf(p.env) };
}

function parseBinary(raw: unknown): RegistryBinary | null {
  const b = (raw ?? null) as Record<string, unknown> | null;
  const archive = b ? httpUrl(b.archive) : null;
  const cmd = b ? str(b.cmd) : null;
  if (!b || !archive || !archive.startsWith("https://") || !cmd) {
    return null;
  }
  const sha = str(b.sha256)?.toLowerCase() ?? null;
  // A checksum that can't be checked is not the same as none: drop the binary.
  if (sha && !SHA256_PATTERN.test(sha)) {
    return null;
  }

  return {
    archive,
    cmd,
    args: strings(b.args),
    env: envOf(b.env),
    sha256: sha,
  };
}

/** The registry's key for this computer, e.g. `darwin-aarch64`; null where it has none. */
export function registryPlatform(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string | null {
  const os = (
    { darwin: "darwin", linux: "linux", win32: "windows" } as Record<
      string,
      string
    >
  )[platform];
  const cpu = ({ arm64: "aarch64", x64: "x86_64" } as Record<string, string>)[
    arch
  ];

  return os && cpu ? `${os}-${cpu}` : null;
}

export type ChosenDistribution =
  | { kind: "binary"; binary: RegistryBinary }
  | { kind: "npx" | "uvx"; pkg: RegistryPackage };

/**
 * How Argus runs an agent here: a checksummed binary first, then npx, then
 * uvx, and an unverified binary only when there's nothing else.
 */
export function chooseDistribution(
  agent: RegistryAgent,
  platform = registryPlatform(),
): ChosenDistribution | null {
  const binary = platform ? agent.binary[platform] : undefined;
  if (binary?.sha256) {
    return { kind: "binary", binary };
  }
  if (agent.npx) {
    return { kind: "npx", pkg: agent.npx };
  }
  if (agent.uvx) {
    return { kind: "uvx", pkg: agent.uvx };
  }

  return binary ? { kind: "binary", binary } : null;
}

function str(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

function httpUrl(value: unknown): string | null {
  const s = str(value);

  return s && /^https?:\/\//.test(s) ? s : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((x): x is string => typeof x === "string")
    : [];
}

function envOf(value: unknown): Record<string, string> {
  const env: Record<string, string> = {};
  if (value && typeof value === "object") {
    for (const [key, v] of Object.entries(value)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && typeof v === "string") {
        env[key] = v;
      }
    }
  }

  return env;
}
