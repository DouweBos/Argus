// Checks `spec/`: the sections in order, their Status lines, the Conformance table, and that every
// cited gallery story, test, link and implementation path exists, so a spec can't silently rot.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const SPEC_DIR = path.join(ROOT, "spec");
const SKIP_FILES = new Set(["README.md", "_template.md"]);

const SECTIONS = [
  "Anatomy",
  "States",
  "Rules",
  "Interactions",
  "Platform notes",
  "Conformance",
  "Open questions",
  "Implementations",
];
const WITHOUT_STATUS = new Set(["Open questions", "Implementations"]);
const PLATFORMS = ["Mac", "iPhone", "iPad", "Windows/Linux", "Android", "Web"];
const CONFORMANCE = [
  "Leads",
  "Matches",
  "Drift",
  "Missing",
  "Not applicable",
  "Unverified",
];
const NEEDS_NOTE = new Set(["Drift", "Not applicable"]);
const GALLERY_DIRS = [
  "clients/apple/ArgusDesktop/Gallery",
  "clients/apple/ArgusRemote/Gallery",
  "clients/android/ui/src/androidDebug",
  "clients/android/desktop/src",
];

function files(dir: string, keep: (name: string) => boolean): string[] {
  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return name === "build" || name === ".build" ? [] : files(full, keep);
    }

    return keep(name) ? [full] : [];
  });
}

const tracked = execFileSync("git", ["ls-files"], {
  cwd: ROOT,
  encoding: "utf8",
}).split("\n");
const galleryText = GALLERY_DIRS.flatMap((dir) =>
  files(path.join(ROOT, dir), (n) => n.endsWith(".swift") || n.endsWith(".kt")),
)
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

function findTest(name: string): string | null {
  const [file, testName] = name.split("#");
  // Two test files can share a name (`actions.test.ts`); any of them may hold the test.
  const matches = tracked.filter((p) => path.basename(p) === file);
  if (matches.length === 0) {
    return `test file \`${file}\` not found`;
  }
  if (
    testName &&
    !matches.some((m) =>
      readFileSync(path.join(ROOT, m), "utf8").includes(testName),
    )
  ) {
    return `test \`${testName}\` not found in ${matches.join(", ")}`;
  }

  return null;
}

/** A literal id, or one built in code from a prefix and a name (`"transcript/\(name)"` with `("plan", …)`). */
function storyExists(id: string): boolean {
  if (galleryText.includes(`"${id}"`)) {
    return true;
  }
  const cut = id.lastIndexOf("/");
  if (cut === -1) {
    return false;
  }
  const prefix = id.slice(0, cut + 1);

  return (
    (galleryText.includes(`"${prefix}\\(`) ||
      galleryText.includes(`"${prefix}$`)) &&
    galleryText.includes(`"${id.slice(cut + 1)}"`)
  );
}

function checkSpec(file: string): string[] {
  const rel = path.relative(ROOT, file);
  const lines = readFileSync(file, "utf8").split("\n");
  const problems: string[] = [];
  const report = (i: number, message: string) =>
    problems.push(`${rel}:${i + 1}: ${message}`);

  if (!lines[0]?.startsWith("# ")) {
    report(0, "a spec starts with a `# Title`");
  }

  const headings = lines.flatMap((line, i) =>
    line.startsWith("## ") ? [{ title: line.slice(3).trim(), i }] : [],
  );
  const titles = headings.map((h) => h.title);
  if (titles.join("|") !== SECTIONS.join("|")) {
    report(
      0,
      `sections must be exactly, in order: ${SECTIONS.join(", ")} (found: ${titles.join(", ")})`,
    );
  }

  for (const [n, heading] of headings.entries()) {
    const end = headings[n + 1]?.i ?? lines.length;
    const body = lines.slice(heading.i + 1, end);
    const first = body.find((l) => l.trim() !== "");
    if (!WITHOUT_STATUS.has(heading.title)) {
      if (!first?.startsWith("Status: ")) {
        report(
          heading.i,
          `"${heading.title}" needs a \`Status:\` line right under its heading`,
        );
      } else if (!/^Status: (observed|confirmed by .*[@#].*)$/.test(first)) {
        report(
          heading.i,
          "Status is `observed` or `confirmed by <@person or #ref>`",
        );
      }
    }
    if (heading.title === "Conformance") {
      checkConformance(body, heading.i + 1, report);
    }
    if (heading.title === "Implementations") {
      body.forEach((line, j) => {
        for (const [, p] of line.matchAll(/`([^`]+\/[^`]+)`/g)) {
          if (!existsSync(path.join(ROOT, p))) {
            report(
              heading.i + 1 + j,
              `implementation path \`${p}\` does not exist`,
            );
          }
        }
      });
    }
  }

  const tag = new RegExp(`^- (\\[(${PLATFORMS.join("|")})\\] )+`);
  lines.forEach((line, i) => {
    for (const [, target] of line.matchAll(/\]\(([^)#]+\.md)(#[^)]*)?\)/g)) {
      if (!existsSync(path.resolve(path.dirname(file), target))) {
        report(i, `link to ${target} does not resolve`);
      }
    }
    if (/^- \[[^\]]+\] /.test(line) && !tag.test(line)) {
      report(
        i,
        `platform tags are ${PLATFORMS.map((p) => `[${p}]`).join(", ")}`,
      );
    }
    if (!tag.test(line)) {
      return;
    }
    const statement = line.replace(tag, "");
    if (!/^Given .+, when .+, then .+/.test(statement)) {
      report(i, "a tagged line reads `Given …, when …, then …`");
    }
    const stories = [...line.matchAll(/story `([^`]+)`/g)].map((m) => m[1]);
    const tests = [...line.matchAll(/test `([^`]+)`/g)].map((m) => m[1]);
    if (stories.length + tests.length === 0 && !/no coverage: \S/.test(line)) {
      report(
        i,
        "a tagged line cites a story `id`, a test `File#name`, or says `no coverage: <reason>`",
      );
    }
    for (const id of stories) {
      if (!storyExists(id)) {
        report(i, `gallery story \`${id}\` not found`);
      }
    }
    for (const name of tests) {
      const missing = findTest(name);
      if (missing) {
        report(i, missing);
      }
    }
  });

  return problems;
}

function checkConformance(
  body: string[],
  offset: number,
  report: (i: number, message: string) => void,
): void {
  const rows = body
    .map((line, j) => ({
      cells: line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
      j,
    }))
    .filter(
      ({ cells }) =>
        cells.length >= 3 && cells[0] !== "Platform" && !/^-+$/.test(cells[0]),
    );
  const seen = new Set<string>();
  for (const { cells, j } of rows) {
    const [platforms, status, note] = cells;
    for (const p of platforms.split(",").map((s) => s.trim())) {
      if (!PLATFORMS.includes(p)) {
        report(
          offset + j,
          `unknown platform "${p}"; use ${PLATFORMS.join(", ")}`,
        );
      }
      seen.add(p);
    }
    if (!CONFORMANCE.includes(status)) {
      report(offset + j, `conformance is one of ${CONFORMANCE.join(", ")}`);
    }
    if (NEEDS_NOTE.has(status) && !note) {
      report(offset + j, `"${status}" says what, in the notes`);
    }
  }
  const missing = PLATFORMS.filter((p) => !seen.has(p));
  if (missing.length > 0) {
    report(offset, `Conformance has no row for ${missing.join(", ")}`);
  }
}

const specs = files(SPEC_DIR, (n) => n.endsWith(".md") && !SKIP_FILES.has(n));
const problems = specs.flatMap(checkSpec);
const index = readFileSync(path.join(SPEC_DIR, "README.md"), "utf8");
for (const spec of specs) {
  const link = path.relative(SPEC_DIR, spec);
  if (!index.includes(`](${link})`)) {
    problems.push(`spec/README.md: the index doesn't list ${link}`);
  }
}

if (problems.length > 0) {
  process.stderr.write(`${problems.join("\n")}\n`);
  process.stderr.write(
    `\n${problems.length} spec problem(s). See spec/README.md.\n`,
  );
  process.exit(1);
}
process.stdout.write(`${specs.length} specs OK\n`);
