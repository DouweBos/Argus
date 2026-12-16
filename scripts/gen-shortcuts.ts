// spec/shortcuts.md's tables: the Mac catalog (written by the Mac app's ShortcutSpecTests) and every
// platform's keys, derived from it. `--check` fails when a platform's keys drift from the spec, collide
// in a scope or take a reserved key, or when the generated table is stale.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const SPEC = path.join(ROOT, "spec", "shortcuts.md");
const DESKTOP = path.join(
  ROOT,
  "clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/Shortcuts.kt",
);
const WEB = path.join(ROOT, "clients/argus-web/src/ui/useKeyboardShortcuts.ts");
const CHECK = process.argv.includes("--check");

type Platform = "Web" | "Windows/Linux";
const FOLLOWERS: Platform[] = ["Windows/Linux", "Web"];

interface Command {
  id: string;
  title: string;
  scope: string;
  mac: string | null;
}
interface Difference {
  id: string;
  platform: Platform;
  key: string | null;
  kind: "deliberate" | "drift" | "only here";
}

/** `a | b \| c` → ["a", "b | c"], unescaping the cells the Mac test escaped. */
function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\([\\`|])/g, "$1"));
}

function tableRows(text: string): string[][] {
  return text
    .split("\n")
    .filter((l) => l.trim().startsWith("|"))
    .map(cells)
    .filter((c) => !/^-+$/.test(c[0]) && c[0] !== "Id" && c[0] !== "Platform");
}

function between(
  text: string,
  name: string,
): { start: number; end: number; body: string } {
  const open = `<!-- ${name}:start -->`;
  const close = `<!-- ${name}:end -->`;
  const start = text.indexOf(open);
  const end = text.indexOf(close);
  if (start === -1 || end === -1) {
    throw new Error(`spec/shortcuts.md has no ${open} … ${close} block`);
  }

  return {
    start: start + open.length,
    end,
    body: text.slice(start + open.length, end),
  };
}

/** The `###` subsection's first table. */
function section(text: string, heading: string): string[][] {
  const at = text.indexOf(`### ${heading}`);
  if (at === -1) {
    throw new Error(`spec/shortcuts.md has no "### ${heading}"`);
  }
  const rest = text.slice(at + heading.length + 4);
  const next = rest.search(/\n#{2,3} /);

  return tableRows(next === -1 ? rest : rest.slice(0, next));
}

const MAC_KEYS: Record<string, string> = {
  "↩": "Enter",
  "⇥": "Tab",
  "⌫": "Backspace",
  "⌦": "Delete",
  "⎋": "Esc",
  "↑": "Up",
  "↓": "Down",
  "←": "Left",
  "→": "Right",
  "↖": "Home",
  "↘": "End",
  "⇞": "PageUp",
  "⇟": "PageDown",
};

function canonical(
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
  key: string,
): string {
  return [mods.ctrl && "Ctrl", mods.alt && "Alt", mods.shift && "Shift", key]
    .filter(Boolean)
    .join("+");
}

/** ⌘ → Ctrl, ⌥ → Alt, ⇧ → Shift, ⌃ → Ctrl; ⌃⌘ together → Alt, since Ctrl+Alt is ⌥⌘'s. */
function fromMac(display: string): string {
  return display
    .split(" ")
    .map((chord) => {
      const glyphs = chord.match(/^[⌃⌥⇧⌘]*/)?.[0] ?? "";
      const key = chord.slice(glyphs.length);
      const cmd = glyphs.includes("⌘");
      const control = glyphs.includes("⌃");

      return canonical(
        {
          ctrl: control !== cmd,
          alt: glyphs.includes("⌥") || (control && cmd),
          shift: glyphs.includes("⇧"),
        },
        MAC_KEYS[key] ?? key.toUpperCase(),
      );
    })
    .join(" ");
}

/** "Cmd+Shift+f" or "Ctrl+Shift+F" → "Ctrl+Shift+F"; the web's Cmd is Ctrl off a Mac. */
function normalize(combo: string): string {
  const parts = combo.split("+");
  const key = parts.pop() ?? "";
  const mods = new Set(parts.map((p) => p.toLowerCase()));

  return canonical(
    {
      ctrl: mods.has("ctrl") || mods.has("cmd"),
      alt: mods.has("alt"),
      shift: mods.has("shift"),
    },
    key.length === 1 ? key.toUpperCase() : key,
  );
}

function desktopKeys(): Map<string, string> {
  const source = readFileSync(DESKTOP, "utf8");
  const entry =
    /^\s*\w+\("([^"]+)", "[^"]+", Key\.\w+, "((?:[^"\\]|\\.)*)"((?:, \w+ = (?:true|false))*)\)/gm;

  return new Map(
    [...source.matchAll(entry)].map(([, id, label, flags]) => [
      id,
      normalize(
        [
          !flags.includes("ctrl = false") && "Ctrl",
          flags.includes("shift") && "Shift",
          flags.includes("alt") && "Alt",
          label.replace(/\\(.)/g, "$1"),
        ]
          .filter(Boolean)
          .join("+"),
      ),
    ]),
  );
}

function webKeys(): Map<string, string> {
  const source = readFileSync(WEB, "utf8");
  const entry = /id: "([^"]+)",[^}]*?combo: "((?:[^"\\]|\\.)*)"/gs;

  return new Map(
    [...source.matchAll(entry)].map(([, id, combo]) => [
      id,
      normalize(combo.replace(/\\(.)/g, "$1")),
    ]),
  );
}

function regenerateMacCatalog(): void {
  if (process.platform !== "darwin") {
    throw new Error(
      "The Mac catalog is written by the Mac app's tests; run this on a Mac",
    );
  }
  execFileSync(
    "xcodebuild",
    [
      "test",
      "-project",
      "clients/apple/ArgusRemote.xcodeproj",
      "-scheme",
      "ArgusDesktop",
      "-destination",
      "platform=macOS",
      "-derivedDataPath",
      ".build/dd",
      "-only-testing:ArgusDesktopTests/ShortcutSpecTests",
    ],
    {
      cwd: ROOT,
      stdio: "pipe",
      env: { ...process.env, TEST_RUNNER_ARGUS_UPDATE_SHORTCUT_SPEC: "1" },
    },
  );
}

if (!CHECK) {
  regenerateMacCatalog();
}

const spec = readFileSync(SPEC, "utf8");
const commands: Command[] = tableRows(between(spec, "mac-catalog").body).map(
  ([id, title, , scope, mac]) => ({
    id: id.replace(/`/g, ""),
    title,
    scope,
    mac: mac === "—" ? null : mac,
  }),
);
const byId = new Map(commands.map((c) => [c.id, c]));
const differences: Difference[] = section(spec, "Platform differences").map(
  ([id, platform, key, kind]) => ({
    id: id.replace(/`/g, ""),
    platform: platform as Platform,
    key: key === "—" ? null : key.replace(/`/g, ""),
    kind: kind as Difference["kind"],
  }),
);
const reserved = section(spec, "Reserved keys").map(([platform, key]) => ({
  platform,
  key: key.replace(/`/g, ""),
}));
const actual: Record<Platform, Map<string, string>> = {
  "Windows/Linux": desktopKeys(),
  Web: webKeys(),
};

const problems: string[] = [];
for (const d of differences) {
  if (!FOLLOWERS.includes(d.platform)) {
    problems.push(
      `Platform differences: "${d.platform}" is ${FOLLOWERS.join(" or ")}`,
    );
  }
  if (!["deliberate", "drift", "only here"].includes(d.kind)) {
    problems.push(
      `Platform differences: ${d.id}'s kind is deliberate, drift or only here`,
    );
  }
  if (d.kind !== "only here" && !byId.has(d.id)) {
    problems.push(`Platform differences: ${d.id} is not in the Mac catalog`);
  }
}

/** What the spec says each command's key is on `platform`: the Mac's, translated, unless decided otherwise. */
function specKeys(
  platform: Platform,
): Map<string, { key: string | null; scope: string }> {
  const keys = new Map<string, { key: string | null; scope: string }>();
  for (const c of commands) {
    const decided = differences.find(
      (d) =>
        d.id === c.id && d.platform === platform && d.kind === "deliberate",
    );
    keys.set(c.id, {
      key: decided ? decided.key : c.mac && fromMac(c.mac),
      scope: c.scope,
    });
  }
  for (const d of differences) {
    if (d.platform === platform && d.kind === "only here") {
      keys.set(d.id, { key: d.key, scope: "global" });
    }
  }

  return keys;
}

const derived = new Map(FOLLOWERS.map((p) => [p, specKeys(p)]));
for (const platform of FOLLOWERS) {
  const keys = derived.get(platform)!;
  const seen = new Map<string, string>();
  // The web only answers to what it binds; Windows/Linux's keymap is the whole catalog, for its next port.
  for (const [id, { key, scope }] of keys) {
    if (!key || (platform === "Web" && !actual.Web.has(id))) {
      continue;
    }
    const slot = `${scope} ${key}`;
    const other = seen.get(slot);
    if (other) {
      problems.push(
        `${platform}: ${other} and ${id} both get ${key} in the ${scope} scope; decide one in Platform differences`,
      );
    }
    seen.set(slot, id);
    const taken = reserved.find(
      (r) => (r.platform === platform || r.platform === "All") && r.key === key,
    );
    if (taken) {
      problems.push(
        `${platform}: ${id} gets ${key}, a reserved key; decide another in Platform differences`,
      );
    }
  }
  for (const [id, key] of actual[platform]) {
    const expected = keys.get(id);
    if (!expected) {
      problems.push(
        `${platform}: ${id} is neither in the Mac catalog nor an "only here" row in Platform differences`,
      );
      continue;
    }
    if (expected.key === key) {
      continue;
    }
    const drift = differences.find(
      (d) =>
        d.id === id &&
        d.platform === platform &&
        d.kind === "drift" &&
        d.key === key,
    );
    if (!drift) {
      problems.push(
        `${platform}: ${id} is ${key} but the spec says ${expected.key ?? "no key"}; fix it, or record a drift row`,
      );
    }
  }
  for (const d of differences.filter(
    (x) => x.platform === platform && x.kind === "drift",
  )) {
    if (actual[platform].get(d.id) !== d.key) {
      problems.push(
        `${platform}: the drift row for ${d.id} is stale (it is ${actual[platform].get(d.id) ?? "not bound"} now); remove it`,
      );
    }
  }
}

function platformTable(): string {
  const ids = [
    ...commands.map((c) => c.id),
    ...differences.filter((d) => d.kind === "only here").map((d) => d.id),
  ].filter((id, i, all) => all.indexOf(id) === i);
  const show = (key: string | null | undefined) => (key ? key : "—");
  const lines = [
    "| Id | Mac | Windows/Linux | Windows/Linux app | Web |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const id of ids) {
    const mac = byId.get(id)?.mac;
    const pc = derived.get("Windows/Linux")!.get(id)?.key;
    const desktop = actual["Windows/Linux"].get(id);
    const web = actual.Web.get(id);
    if (!mac && !pc && !desktop && !web) {
      continue;
    }
    const cell = (s: string) =>
      s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\|/g, "\\|");
    lines.push(
      `| \`${id}\` | ${cell(show(mac))} | ${cell(show(pc))} | ${cell(show(desktop))} | ${cell(show(web))} |`,
    );
  }

  return lines.join("\n");
}

const block = between(spec, "platform-keys");
const table = `\n${platformTable()}\n`;
if (block.body !== table) {
  if (CHECK) {
    problems.push(
      "spec/shortcuts.md's platform table is stale: run pnpm gen:shortcuts",
    );
  } else {
    writeFileSync(
      SPEC,
      spec.slice(0, block.start) + table + spec.slice(block.end),
    );
  }
}

if (problems.length > 0) {
  process.stderr.write(
    `${problems.join("\n")}\n\n${problems.length} shortcut problem(s). See spec/shortcuts.md.\n`,
  );
  process.exit(1);
}
process.stdout.write(`${commands.length} shortcuts OK\n`);
