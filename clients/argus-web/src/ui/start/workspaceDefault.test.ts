import { describe, expect, it } from "vitest";
import { defaultWorkspace, followDefault } from "./workspaceDefault";

const home = { sessionId: "s", repoRoot: "/r" };

describe("defaultWorkspace", () => {
  it("opens a project's home on its setting, current when unset", () => {
    expect(
      defaultWorkspace(
        { kind: "project_root", new_agent_workspace: "worktree" },
        home,
      ),
    ).toBe("worktree");
    expect(defaultWorkspace({ kind: "project_root" }, home)).toBe("current");
  });

  it("keeps a worktree session in its own checkout", () => {
    expect(
      defaultWorkspace({ kind: "worktree", new_agent_workspace: "worktree" }, home),
    ).toBe("current");
  });
});

describe("followDefault", () => {
  it("moves to a changed default until the user picks a workspace", () => {
    expect(followDefault("current", false, "worktree")).toBe("worktree");
    expect(followDefault("existing", true, "worktree")).toBe("existing");
  });
});
