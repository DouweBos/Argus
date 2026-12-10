import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveHostArgusConfig } from "../userProjectSettings/store";
import { loadArgusConfig } from "./argusConfig";

type Provider = (file: string) => string | undefined;

/**
 * Stands in for the files a test describes: a lone config is stored for the
 * project, while a base and a `.argus.local.json` pair go through the one-time
 * import of both, which layers them the way older versions read them.
 */
let exists: (file: string) => boolean;
let read: Provider;
const mockExistsSync = {
  mockReturnValue: (v: boolean) => (exists = () => v),
  mockImplementation: (f: (p: string) => boolean) => (exists = f),
};
const mockReadFileSync = {
  mockReturnValue: (v: string) => (read = () => v),
  mockImplementation: (f: Provider) => (read = f),
};

let repo: string;

function load() {
  const base = path.join(repo, ".argus.json");
  const local = path.join(repo, ".argus.local.json");
  const has = (f: string) => exists(f) && read(f) !== undefined;
  if (has(base) && !has(local)) {
    saveHostArgusConfig(repo, JSON.parse(read(base)!));
  } else {
    for (const f of [base, local].filter(has)) {
      fs.writeFileSync(f, read(f)!);
    }
  }

  return loadArgusConfig(repo);
}

describe("loadArgusConfig", () => {
  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), "argus-setup-"));
    exists = () => false;
    read = () => undefined;
  });
  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true });
  });

  it("returns default config when no files exist", () => {
    mockExistsSync.mockReturnValue(false);
    const config = load();
    expect(config.setup.copy).toEqual([]);
    expect(config.setup.symlink).toEqual([]);
    expect(config.setup.commands).toEqual([]);
    expect(config.terminals).toEqual([]);
    expect(config.workspace_env).toEqual([]);
    expect(config.run).toEqual([]);
  });

  it("parses .argus.json with setup block", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        setup: {
          copy: ["node_modules"],
          symlink: [".env"],
          commands: ["pnpm install"],
        },
      }),
    );

    const config = load();
    expect(config.setup.copy).toEqual(["node_modules"]);
    expect(config.setup.symlink).toEqual([".env"]);
    expect(config.setup.commands).toEqual(["pnpm install"]);
  });

  it("parses run as an array of RunCommand entries", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        run: [
          {
            title: "Dev",
            command: "pnpm dev",
            cwd: "packages/app",
            restartOnRerun: true,
          },
          { title: "Tests", command: "pnpm test", restartOnRerun: false },
        ],
      }),
    );

    const config = load();
    expect(config.run).toEqual([
      {
        title: "Dev",
        command: "pnpm dev",
        cwd: "packages/app",
        restartOnRerun: true,
      },
      {
        title: "Tests",
        command: "pnpm test",
        cwd: undefined,
        restartOnRerun: false,
      },
    ]);
  });

  it("rejects the legacy string form of run", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(JSON.stringify({ run: "pnpm start" }));

    expect(() => load()).toThrow(/must be an array/);
  });

  it("merges local config on top of base", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) => {
      if (String(p).includes("local")) {
        return JSON.stringify({
          setup: {
            copy: ["Pods"],
            symlink: [".env.local"],
            commands: [],
          },
          terminals: [{ name: "Local", dir: "." }],
        });
      }

      return JSON.stringify({
        setup: {
          copy: ["node_modules"],
          symlink: [".env"],
          commands: ["pnpm install"],
        },
        terminals: [{ name: "Shell", dir: "." }],
      });
    });

    const config = load();
    // copy should be deduped-concatenated
    expect(config.setup.copy).toEqual(["node_modules", "Pods"]);
    expect(config.setup.symlink).toEqual([".env", ".env.local"]);
    // commands from base kept, local has empty
    expect(config.setup.commands).toEqual(["pnpm install"]);
    // terminals concatenated
    expect(config.terminals).toHaveLength(2);
  });

  it("keeps team booleans a local file leaves unset", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) =>
      String(p).includes("local")
        ? JSON.stringify({ browser_url: "http://localhost:3000" })
        : JSON.stringify({
            single_runtime: true,
            auto_continue_on_limit: true,
          }),
    );

    const config = load();
    expect(config.single_runtime).toBe(true);
    expect(config.auto_continue_on_limit).toBe(true);
  });

  it("lets a local file override team booleans it sets", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) =>
      String(p).includes("local")
        ? JSON.stringify({
            single_runtime: false,
            auto_continue_on_limit: true,
          })
        : JSON.stringify({
            single_runtime: true,
            auto_continue_on_limit: false,
          }),
    );

    const config = load();
    expect(config.single_runtime).toBe(false);
    expect(config.auto_continue_on_limit).toBe(true);
  });

  it("ignores a retired verify block", () => {
    mockExistsSync.mockImplementation((p) => !String(p).includes("local"));
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        browser_url: "http://x",
        verify: { checks: ["pnpm lint"] },
      }),
    );
    const config = load();
    expect(config.browser_url).toBe("http://x");
    expect(config).not.toHaveProperty("verify");
  });

  it("trims teardown commands and drops an empty block", () => {
    mockExistsSync.mockImplementation((p) => !String(p).includes("local"));
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        teardown: { commands: [" docker compose down ", "", 3] },
      }),
    );
    expect(load().teardown).toEqual({
      commands: ["docker compose down"],
    });

    mockReadFileSync.mockReturnValue(
      JSON.stringify({ teardown: { commands: [] } }),
    );
    expect(load().teardown).toBeNull();
  });

  it("defaults unset booleans after merging", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockReturnValue(JSON.stringify({}));

    const config = load();
    expect(config.single_runtime).toBe(false);
    expect(config.auto_continue_on_limit).toBe(false);
  });

  it("local workspace_env overrides base", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) => {
      if (String(p).includes("local")) {
        return JSON.stringify({
          setup: {},
          workspace_env: {
            name: "LOCAL_PORT",
            base_value: 4000,
            range: 50,
            strategy: "sequential",
          },
        });
      }

      return JSON.stringify({
        setup: {},
        workspace_env: {
          name: "PORT",
          base_value: 3000,
          range: 100,
          strategy: "hash",
        },
      });
    });

    const config = load();
    expect(config.workspace_env).toHaveLength(1);
    expect(config.workspace_env[0].name).toBe("LOCAL_PORT");
  });

  it("parses related_projects from config", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        related_projects: [
          { path: "../backend", description: "Backend API" },
          { path: "../shared", description: "Shared lib" },
        ],
      }),
    );

    const config = load();
    expect(config.related_projects).toHaveLength(2);
    expect(config.related_projects![0]).toEqual({
      path: "../backend",
      description: "Backend API",
    });
    expect(config.related_projects![1]).toEqual({
      path: "../shared",
      description: "Shared lib",
    });
  });

  it("returns empty related_projects when field is absent", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(JSON.stringify({ setup: {} }));

    const config = load();
    expect(config.related_projects).toEqual([]);
  });

  it("filters invalid related_projects entries", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        related_projects: [
          { path: "../valid", description: "Valid" },
          { description: "Missing path" },
          "not an object",
          null,
          { path: 123, description: "Numeric path" },
        ],
      }),
    );

    const config = load();
    expect(config.related_projects).toHaveLength(1);
    expect(config.related_projects![0].path).toBe("../valid");
  });

  it("defaults missing description to empty string in related_projects", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        related_projects: [{ path: "../no-desc" }],
      }),
    );

    const config = load();
    expect(config.related_projects).toHaveLength(1);
    expect(config.related_projects![0].description).toBe("");
  });

  it("deduplicates related_projects when merging local config", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) => {
      if (String(p).includes("local")) {
        return JSON.stringify({
          setup: {},
          related_projects: [
            { path: "../backend", description: "Backend (local override)" },
            { path: "../new-project", description: "New project" },
          ],
        });
      }

      return JSON.stringify({
        setup: {},
        related_projects: [
          { path: "../backend", description: "Backend API" },
          { path: "../shared", description: "Shared lib" },
        ],
      });
    });

    const config = load();
    // backend should not be duplicated — base wins.
    expect(config.related_projects).toHaveLength(3);
    const paths = config.related_projects!.map((p) => p.path);
    expect(paths).toEqual(["../backend", "../shared", "../new-project"]);
    // Base description preserved for the duplicate.
    expect(config.related_projects![0].description).toBe("Backend API");
  });

  it("local browser_url overrides base when merging", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) => {
      if (String(p).includes("local")) {
        return JSON.stringify({
          setup: {},
          browser_url: "http://localhost:4000",
        });
      }

      return JSON.stringify({
        setup: {},
        browser_url: "http://localhost:3000",
      });
    });

    const config = load();
    expect(config.browser_url).toBe("http://localhost:4000");
  });

  it("keeps base browser_url when local omits it", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) => {
      if (String(p).includes("local")) {
        return JSON.stringify({ setup: {} });
      }

      return JSON.stringify({
        setup: {},
        browser_url: "http://localhost:3000",
      });
    });

    const config = load();
    expect(config.browser_url).toBe("http://localhost:3000");
  });

  it("parses object-form copy entries with excludes", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({
        setup: {
          copy: [
            ".env",
            { path: ".claude", exclude: ["projects/**/worktrees/**"] },
          ],
          symlink: [{ path: ".env" }],
        },
      }),
    );

    const config = load();
    expect(config.setup.copy).toEqual([
      ".env",
      { path: ".claude", exclude: ["projects/**/worktrees/**"] },
    ]);
    // No `exclude` → object form is preserved (still an object) so the rest
    // of the pipeline can treat all entries uniformly.
    expect(config.setup.symlink).toEqual([{ path: ".env" }]);
  });

  it("throws when a copy entry's path is missing", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({ setup: { copy: [{ exclude: ["foo"] }] } }),
    );
    expect(() => load()).toThrow(/setup\.copy\[0]\.path/);
  });

  it("throws when a copy entry's exclude is not an array of strings", () => {
    mockExistsSync.mockImplementation((p: string) => {
      return String(p).endsWith(".argus.json") && !String(p).includes("local");
    });
    mockReadFileSync.mockReturnValue(
      JSON.stringify({ setup: { copy: [{ path: ".claude", exclude: "x" }] } }),
    );
    expect(() => load()).toThrow(/exclude/);
  });

  it("dedupes setup entries by path when merging local config", () => {
    mockExistsSync.mockReturnValue(true);
    mockReadFileSync.mockImplementation((p: string) => {
      if (String(p).includes("local")) {
        return JSON.stringify({
          setup: {
            copy: [{ path: ".claude", exclude: ["projects/**"] }],
          },
        });
      }

      return JSON.stringify({ setup: { copy: [".claude", "node_modules"] } });
    });

    const config = load();
    // Local's structured `.claude` replaces base's bare `.claude`; node_modules survives.
    expect(config.setup.copy).toEqual([
      "node_modules",
      { path: ".claude", exclude: ["projects/**"] },
    ]);
  });

  it("skips a checked-in file that isn't valid JSON", () => {
    fs.writeFileSync(path.join(repo, ".argus.json"), "{invalid json");

    expect(loadArgusConfig(repo).run).toEqual([]);
  });
});
