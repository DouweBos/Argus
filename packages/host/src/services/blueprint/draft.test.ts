import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { buildDraftPrompt, clip, githubSlug, sanitizeBlueprintDraft } =
  await import("./draft");

// Origins hold resolved paths, which carry a drive letter on Windows.
const A = path.resolve("/w/a");
const B = path.resolve("/w/b");

const origins = [
  {
    path: A,
    slug: "me/a",
    visibility: "public" as const,
    isTemplate: false,
  },
  {
    path: B,
    slug: "me/b",
    visibility: "private" as const,
    isTemplate: true,
  },
];

describe("clip", () => {
  it("cuts at a word boundary", () => {
    expect(clip("copy the asset catalog", 16)).toBe("copy the asset");
    expect(clip("  short   one ", 50)).toBe("short one");
  });
});

describe("githubSlug", () => {
  it("reads ssh and https remotes", () => {
    expect(githubSlug("git@github.com:me/app.git")).toBe("me/app");
    expect(githubSlug("https://github.com/me/app")).toBe("me/app");
    expect(githubSlug("https://gitlab.com/me/app")).toBeNull();
  });
});

describe("sanitizeBlueprintDraft", () => {
  it("keeps only the given projects and reads GitHub defaults from origin", () => {
    const draft = sanitizeBlueprintDraft(
      {
        name: "Mac app",
        summary: "SwiftUI",
        instructions: "Copy release.yml",
        references: [
          { path: "/w/a", note: "workflows" },
          { path: "/elsewhere", note: "nope" },
        ],
        copy_project_settings_from: "/w/b",
      },
      origins,
    );
    expect(draft).toEqual({
      name: "Mac app",
      summary: "SwiftUI",
      parent_dir: path.resolve("/w"),
      instructions: "Copy release.yml",
      scaffold: { kind: "github_template", repo: "me/b" },
      github: { enabled: true, owner: "me", visibility: "public" },
      references: [
        { path: A, note: "workflows" },
        { path: B, note: "" },
      ],
      copy_project_settings_from: B,
    });
  });

  it("rejects a reply without instructions", () => {
    expect(sanitizeBlueprintDraft({ name: "x" }, origins)).toBeNull();
  });

  it("falls back to the first project for settings", () => {
    const draft = sanitizeBlueprintDraft(
      { instructions: "x", copy_project_settings_from: "/nope" },
      [{ ...origins[0], isTemplate: false }],
    );
    expect(draft?.copy_project_settings_from).toBe(A);
    expect(draft?.scaffold).toEqual({ kind: "empty" });
  });
});

describe("buildDraftPrompt", () => {
  it("gives each project's stored settings instead of pointing at a repo file", () => {
    const prompt = buildDraftPrompt([
      {
        ...origins[0],
        settings: { run: [{ title: "Dev", command: "pnpm dev" }] },
      },
      origins[1],
    ]);

    expect(prompt).toContain("## Their Argus project settings");
    expect(prompt).toContain(`### ${A}`);
    expect(prompt).toContain('"command": "pnpm dev"');
    expect(prompt).not.toContain(`### ${B}`);
    expect(prompt).not.toContain(".argus.json");
  });
});
