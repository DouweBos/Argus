import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { appState } from "../../state";
import { isGitRepo, collectAllProjects } from "./projectDiscovery";
import { ensureRepoRegistered } from "./projects";

// Mock fs so we don't hit the real filesystem.
vi.mock("node:fs", async () => {
  const actual = await vi.importActual<typeof fs>("node:fs");

  return {
    ...actual,
    default: {
      ...actual,
      existsSync: vi.fn(),
      readFileSync: vi.fn(),
    },
    existsSync: vi.fn(),
    readFileSync: vi.fn(),
  };
});

// Mock session manager to prevent real git/fs operations.
vi.mock("../session/manager", () => ({
  addRepoRoot: vi.fn(),
  createHeadSession: vi.fn(),
}));

// Mock main.ts to avoid Electron imports.
vi.mock("../../main", () => ({
  getMainWindow: () => null,
}));

// Registered roots are absolute in the host's own spelling (a drive on Windows).
const FRONTEND = path.resolve("/projects/frontend");
const BACKEND = path.resolve("/projects/backend");
const mockExistsSync = vi.mocked(fs.existsSync);
const mockReadFileSync = vi.mocked(fs.readFileSync);
const { addRepoRoot, createHeadSession } = await import("../session/manager");
const mockAddRepoRoot = vi.mocked(addRepoRoot);
const mockCreateHeadSession = vi.mocked(createHeadSession);

describe("projects service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appState.repoRoots.clear();
    appState.sessions.clear();
  });

  // ---------------------------------------------------------------------------
  // isGitRepo
  // ---------------------------------------------------------------------------

  describe("isGitRepo", () => {
    it("returns true when .git exists", () => {
      mockExistsSync.mockReturnValue(true);
      expect(isGitRepo("/some/repo")).toBe(true);
      expect(mockExistsSync).toHaveBeenCalledWith(
        path.join("/some/repo", ".git"),
      );
    });

    it("returns false when .git does not exist", () => {
      mockExistsSync.mockReturnValue(false);
      expect(isGitRepo("/not/a/repo")).toBe(false);
    });

    it("returns false when existsSync throws", () => {
      mockExistsSync.mockImplementation(() => {
        throw new Error("permission denied");
      });
      expect(isGitRepo("/forbidden")).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // ensureRepoRegistered
  // ---------------------------------------------------------------------------

  describe("ensureRepoRegistered", () => {
    it("is a no-op when repo is already registered", () => {
      appState.repoRoots.add("/already/here");
      ensureRepoRegistered("/already/here");
      expect(mockAddRepoRoot).not.toHaveBeenCalled();
      expect(mockCreateHeadSession).not.toHaveBeenCalled();
    });

    it("registers and creates head session for a valid git repo", () => {
      mockExistsSync.mockReturnValue(true); // .git exists
      ensureRepoRegistered("/new/repo");
      expect(mockAddRepoRoot).toHaveBeenCalledWith("/new/repo");
      expect(mockCreateHeadSession).toHaveBeenCalledWith("/new/repo");
    });

    it("throws when the path is not a git repo", () => {
      mockExistsSync.mockReturnValue(false); // .git does not exist
      expect(() => ensureRepoRegistered("/not/git")).toThrow(
        "Not a git repository",
      );
      expect(mockAddRepoRoot).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // collectAllProjects
  // ---------------------------------------------------------------------------

  describe("collectAllProjects", () => {
    it("returns empty array when no repos are registered", () => {
      expect(collectAllProjects()).toEqual([]);
    });

    it("returns registered repos even without config files", () => {
      appState.repoRoots.add("/projects/frontend");
      // loadArgusConfig will try to read files — make them not exist.
      mockExistsSync.mockReturnValue(false);

      const projects = collectAllProjects();
      expect(projects).toHaveLength(1);
      expect(projects[0]).toMatchObject({
        path: "/projects/frontend",
        registered: true,
        source: "/projects/frontend",
      });
      expect(projects[0].description).toContain("frontend");
    });

    it("discovers related projects from config", () => {
      appState.repoRoots.add("/projects/frontend");

      // Return .argus.json with related_projects for the frontend repo.
      mockExistsSync.mockImplementation((p: fs.PathLike) => {
        const s = String(p);

        return s.endsWith(".argus.json") && !s.includes("local");
      });
      mockReadFileSync.mockReturnValue(
        JSON.stringify({
          related_projects: [
            { path: "../backend", description: "Backend API" },
            { path: "../shared-lib", description: "Shared library" },
          ],
        }),
      );

      const projects = collectAllProjects();
      expect(projects).toHaveLength(3);

      const backend = projects.find((p) => p.path.endsWith("backend"));
      expect(backend).toBeDefined();
      expect(backend!.description).toBe("Backend API");
      expect(backend!.registered).toBe(false);
      expect(backend!.source).toBe("/projects/frontend");

      const shared = projects.find((p) => p.path.endsWith("shared-lib"));
      expect(shared).toBeDefined();
      expect(shared!.description).toBe("Shared library");
    });

    it("deduplicates when a related project is also registered", () => {
      appState.repoRoots.add(FRONTEND);
      appState.repoRoots.add(BACKEND);

      // Frontend config lists backend as related.
      mockExistsSync.mockImplementation((p: fs.PathLike) => {
        const s = String(p);

        return s.endsWith(".argus.json") && !s.includes("local");
      });
      mockReadFileSync.mockImplementation((p: fs.PathOrFileDescriptor) => {
        if (String(p).startsWith(FRONTEND)) {
          return JSON.stringify({
            related_projects: [
              { path: "../backend", description: "Backend API" },
            ],
          });
        }

        return JSON.stringify({});
      });

      const projects = collectAllProjects();
      // Should have exactly 2 entries, not 3 (no duplicate for backend).
      expect(projects).toHaveLength(2);

      const backend = projects.find((p) => p.path === BACKEND);
      expect(backend).toBeDefined();
      // Description should be upgraded from the generic "Registered project" to
      // the specific one from the related_projects config.
      expect(backend!.description).toBe("Backend API");
      expect(backend!.registered).toBe(true);
    });

    it("marks related projects as registered when they are in repoRoots", () => {
      appState.repoRoots.add(FRONTEND);
      appState.repoRoots.add(BACKEND);

      mockExistsSync.mockImplementation((p: fs.PathLike) => {
        const s = String(p);

        return s.endsWith(".argus.json") && !s.includes("local");
      });
      mockReadFileSync.mockImplementation((p: fs.PathOrFileDescriptor) => {
        if (String(p).startsWith(FRONTEND)) {
          return JSON.stringify({
            related_projects: [
              { path: "../backend", description: "Backend API" },
            ],
          });
        }

        return JSON.stringify({});
      });

      const projects = collectAllProjects();
      const backend = projects.find((p) => p.path === BACKEND);
      expect(backend!.registered).toBe(true);
    });

    it("handles config load failure gracefully", () => {
      appState.repoRoots.add("/projects/broken");

      // Config file "exists" but readFileSync throws.
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockImplementation(() => {
        throw new Error("corrupt file");
      });

      // Should not throw — just skip the broken config.
      const projects = collectAllProjects();
      expect(projects).toHaveLength(1);
      expect(projects[0].path).toBe("/projects/broken");
    });
  });
});
