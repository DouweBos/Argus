import type { PathSafetyEnv } from "./pathSafety";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_DELETE_PATHS,
  RECENT_MS,
  checkDeletePaths,
  deniedReason,
  lexicalRefusal,
} from "./pathSafety";

const DAY = 24 * 60 * 60 * 1000;

let root: string;
let home: string;
let env: PathSafetyEnv;

/** A file or folder under the fake home, aged past the 24h window. */
function make(rel: string, opts: { dir?: boolean; bytes?: number } = {}) {
  const abs = path.join(home, rel);
  if (opts.dir) {
    fs.mkdirSync(abs, { recursive: true });
  } else {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, "x".repeat(opts.bytes ?? 10));
  }
  age(abs);

  return abs;
}

function age(abs: string, ms = 3 * DAY): void {
  const when = new Date(Date.now() - ms);
  fs.utimesSync(abs, when, when);
}

/** Age a whole tree, deepest first so parents keep their old mtime. */
function ageTree(abs: string): void {
  const stat = fs.lstatSync(abs);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(abs)) {
      ageTree(path.join(abs, name));
    }
  }
  if (!stat.isSymbolicLink()) {
    age(abs);
  }
}

describe("pathSafety", () => {
  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pathsafe-")));
    home = path.join(root, "home");
    fs.mkdirSync(home);
    env = {
      home,
      now: Date.now(),
      uid: typeof process.getuid === "function" ? process.getuid() : null,
    };
  });

  afterEach(() => {
    fs.rmSync(root, { force: true, recursive: true });
  });

  describe("lexicalRefusal", () => {
    it("refuses relative paths and ~user", () => {
      expect(lexicalRefusal("Work/app/build", home)).toMatch(/absolute/);
      expect(lexicalRefusal("~other/build", home)).toMatch(/absolute/);
    });

    it("refuses any .. segment, even one that lands back inside home", () => {
      expect(lexicalRefusal("~/Work/app/../app/build", home)).toBe(
        "contains ..",
      );
      expect(lexicalRefusal("~/Work/../.ssh/id_rsa", home)).toBe("contains ..");
    });

    it("refuses home itself, its top-level folders and anything outside", () => {
      expect(lexicalRefusal("~", home)).toBe("is your home folder");
      expect(lexicalRefusal(home + "/", home)).toBe("is your home folder");
      expect(lexicalRefusal("~/Work", home)).toMatch(/top-level/);
      expect(lexicalRefusal("/etc/hosts", home)).toMatch(/outside/);
      expect(lexicalRefusal(path.join(root, "elsewhere/x"), home)).toMatch(
        /outside/,
      );
    });

    it("allows build output deep inside home", () => {
      expect(lexicalRefusal("~/Work/app/build", home)).toBeNull();
      expect(lexicalRefusal(`${home}/Library/Caches/thing`, home)).toBeNull();
    });
  });

  describe("deniedReason", () => {
    it.each([
      [".ssh/id_rsa"],
      [".claude/projects"],
      ["Library/Keychains/login.keychain-db"],
      ["Documents/old"],
      ["desktop/stuff"],
      ["Pictures/x"],
      ["Library/Messages/Attachments"],
      ["Library/Mobile Documents/com~apple~CloudDocs/x"],
      ["Movies/Photos Library.photoslibrary/originals"],
      ["Work/app/.git/objects"],
      ["Work/app/.env.local"],
      [".argus/sessions"],
      [".argus/worktrees/Argus-argus-worktrees"],
      [".argus/worktrees/Argus-argus-worktrees/slot-01"],
      [".argus-mac-dev/state.json"],
    ])("refuses %s", (rel) => {
      expect(deniedReason(rel)).not.toBeNull();
    });

    it.each([
      [".argus/worktrees/Argus-argus-worktrees/slot-01/node_modules"],
      [".argus/automation-runs/r1/scratch"],
      [".android/avd/old.avd"],
      [".local/share/mise/installs/node/20.18.0"],
      ["Library/Developer/Xcode/DerivedData/App-abc"],
    ])("allows %s", (rel) => {
      expect(deniedReason(rel)).toBeNull();
    });
  });

  describe("checkDeletePaths", () => {
    it("measures what it would delete and reports what is already gone", async () => {
      make("Work/app/build/out.bin", { bytes: 5000 });
      ageTree(path.join(home, "Work"));

      const { ok, refusals } = await checkDeletePaths(
        ["~/Work/app/build", "~/Work/app/dist"],
        env,
      );

      expect(refusals).toEqual([]);
      expect(ok).toHaveLength(2);
      expect(ok[0]).toMatchObject({ input: "~/Work/app/build" });
      expect(ok[0].bytes).toBeGreaterThanOrEqual(5000);
      expect(ok[1]).toEqual({ input: "~/Work/app/dist", real: null, bytes: 0 });
    });

    it("folds a path inside another listed path into it", async () => {
      make("Work/app/build/a/b.bin");
      ageTree(path.join(home, "Work"));

      const { ok } = await checkDeletePaths(
        ["~/Work/app/build/a", "~/Work/app/build", "~/Work/app/build"],
        env,
      );

      expect(ok.map((p) => p.input)).toEqual(["~/Work/app/build"]);
    });

    it("refuses a symlink whose parent resolves outside home", async () => {
      const outside = path.join(root, "outside");
      fs.mkdirSync(path.join(outside, "build"), { recursive: true });
      make("Work/app", { dir: true });
      fs.symlinkSync(outside, path.join(home, "Work/app/link"));
      ageTree(outside);

      const { refusals } = await checkDeletePaths(
        ["~/Work/app/link/build"],
        env,
      );

      expect(refusals).toEqual([
        {
          path: "~/Work/app/link/build",
          reason: "resolves outside your home folder",
        },
      ]);
    });

    it("refuses a path that resolves into a denylisted folder", async () => {
      make(".ssh/keys/id_rsa");
      make("Work/app", { dir: true });
      fs.symlinkSync(
        path.join(home, ".ssh"),
        path.join(home, "Work/app/cache"),
      );

      const { refusals } = await checkDeletePaths(
        ["~/Work/app/cache/keys"],
        env,
      );

      expect(refusals[0].reason).toMatch(/resolves to .*\.ssh/);
    });

    it("refuses a path that is itself a symlink", async () => {
      make("Work/app/real/x.bin");
      fs.symlinkSync(
        path.join(home, "Work/app/real"),
        path.join(home, "Work/app/build"),
      );

      const { refusals } = await checkDeletePaths(["~/Work/app/build"], env);

      expect(refusals[0].reason).toMatch(/symlink/);
    });

    it("refuses a whole checkout", async () => {
      make("Work/other-app/.git/HEAD");
      make("Work/old-worktree/.git");
      ageTree(path.join(home, "Work"));

      const { refusals } = await checkDeletePaths(
        ["~/Work/other-app", "~/Work/old-worktree"],
        env,
      );

      expect(refusals.map((r) => r.path)).toEqual([
        "~/Work/other-app",
        "~/Work/old-worktree",
      ]);
      expect(refusals[0].reason).toMatch(/delete_session/);
    });

    it("refuses anything touched in the last 24 hours, deep inside too", async () => {
      make("Work/app/build/old.bin");
      ageTree(path.join(home, "Work"));
      const fresh = path.join(home, "Work/app/build/fresh.bin");
      fs.writeFileSync(fresh, "new");
      age(fresh, RECENT_MS / 2);
      age(path.join(home, "Work/app/build"));

      const { ok, refusals } = await checkDeletePaths(
        ["~/Work/app/build"],
        env,
      );

      expect(ok).toEqual([]);
      expect(refusals[0].reason).toMatch(
        /modified 1[12]h ago, so it may still be in use/,
      );
    });

    it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
      "refuses what would need sudo",
      async () => {
        make("Work/app/build/locked/x.bin");
        ageTree(path.join(home, "Work"));
        fs.chmodSync(path.join(home, "Work/app/build/locked"), 0o555);

        try {
          const { refusals } = await checkDeletePaths(
            ["~/Work/app/build"],
            env,
          );

          expect(refusals[0].reason).toMatch(/needs sudo or chmod/);
        } finally {
          fs.chmodSync(path.join(home, "Work/app/build/locked"), 0o755);
        }
      },
    );

    it("refuses everything when one path is bad", async () => {
      make("Work/app/build/x.bin");
      ageTree(path.join(home, "Work"));

      const { ok, refusals } = await checkDeletePaths(
        ["~/Work/app/build", "~/Documents/taxes"],
        env,
      );

      expect(ok).toEqual([]);
      expect(refusals).toEqual([
        { path: "~/Documents/taxes", reason: "is under ~/Documents" },
      ]);
    });

    it("caps how many paths one proposal may name", async () => {
      const many = Array.from(
        { length: MAX_DELETE_PATHS + 1 },
        (_, i) => `~/Work/app/build-${i}`,
      );

      const { refusals } = await checkDeletePaths(many, env);

      expect(refusals[0].reason).toMatch(/at most 50/);
    });
  });
});
