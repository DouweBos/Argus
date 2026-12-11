import type { Proposal } from "./models";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Refs `for-each-ref` reports, and branches `ls-remote` finds on origin. */
const git = { refs: [] as string[], onOrigin: [] as string[] };
const githubGet = vi.fn();

vi.mock("../../session/git", () => ({
  git: vi.fn(async (_cwd: string, args: string[]) => {
    if (args[0] === "check-ref-format") {
      return args[2];
    }
    if (args[0] === "remote") {
      return "origin\n";
    }
    if (args[0] === "for-each-ref") {
      return git.refs.join("\n");
    }
    if (args[0] === "ls-remote") {
      const branch = args[3]!.replace("refs/heads/", "");

      return git.onOrigin.includes(branch) ? `abc\trefs/heads/${branch}\n` : "";
    }
    throw `unexpected git ${args.join(" ")}`;
  }),
}));
vi.mock("../../github/readOnly", () => ({
  githubGet: (...args: unknown[]) => githubGet(...args),
}));
vi.mock("../../github/pullRequests", () => ({
  getGithubSlugs: async () => ["Acme/App"],
}));
vi.mock("../../session/defaultBranch", () => ({
  readDefaultBranch: () => "main",
}));
vi.mock("../../session/argusConfig", () => ({
  isBranchProtected: (_repo: string, branch: string) => branch === "release",
}));

const { resolveProposalLanding } = await import("./landing");
const { appState } = await import("../../../state");

const PR_SOURCE = {
  source_id: "github-prs",
  external_id: "Acme/App#57",
  url: "https://github.com/Acme/App/pull/57",
};

function proposal(
  patch: Partial<Pick<Proposal, "cta" | "source_ref">> = {},
): Pick<Proposal, "cta" | "repo_root" | "source_ref"> {
  return { cta: null, source_ref: null, repo_root: "/src/app", ...patch };
}

function startCta(branch: string | null) {
  return {
    kind: "start_session" as const,
    label: "Fix",
    url: null,
    branch,
    force: false,
    session_id: null,
    paths: null,
  };
}

describe("resolveProposalLanding", () => {
  beforeEach(() => {
    appState.sessions.clear();
    git.refs = [];
    git.onOrigin = [];
    githubGet.mockReset();
  });

  it("starts a new branch when nothing names one", async () => {
    await expect(resolveProposalLanding(proposal())).resolves.toEqual({
      kind: "new_branch",
    });
  });

  it("hands the work to the session that has the branch", async () => {
    appState.sessions.set("mine", {
      id: "mine",
      kind: "worktree",
      repo_root: "/src/app",
      branch: "fix-ci",
    } as never);

    const landing = await resolveProposalLanding(
      proposal({ cta: startCta("fix-ci") }),
    );

    expect(landing).toMatchObject({
      kind: "existing_session",
      session: { id: "mine" },
    });
  });

  it("ignores a session on the same branch in another project", async () => {
    appState.sessions.set("other", {
      id: "other",
      kind: "worktree",
      repo_root: "/src/other",
      branch: "fix-ci",
    } as never);
    git.refs = ["refs/heads/fix-ci"];

    await expect(
      resolveProposalLanding(proposal({ cta: startCta("fix-ci") })),
    ).resolves.toEqual({ kind: "existing_branch", branch: "fix-ci" });
  });

  it("works on a branch that only exists on the remote", async () => {
    git.onOrigin = ["fix-ci"];

    await expect(
      resolveProposalLanding(proposal({ cta: startCta("fix-ci") })),
    ).resolves.toEqual({ kind: "existing_branch", branch: "fix-ci" });
  });

  it("starts a new branch when the named one does not exist", async () => {
    await expect(
      resolveProposalLanding(proposal({ cta: startCta("nope") })),
    ).resolves.toEqual({ kind: "new_branch" });
  });

  it("never lands on the default or a protected branch", async () => {
    git.refs = ["refs/heads/main", "refs/heads/release"];

    for (const branch of ["main", "release"]) {
      await expect(
        resolveProposalLanding(proposal({ cta: startCta(branch) })),
      ).resolves.toEqual({ kind: "new_branch" });
    }
  });

  it("falls back to the head branch of the source PR", async () => {
    githubGet.mockResolvedValue(
      "open\tproposal-delete-paths-cta-019e85\tAcme/App\n",
    );

    await expect(
      resolveProposalLanding(proposal({ source_ref: PR_SOURCE })),
    ).resolves.toEqual({
      kind: "existing_branch",
      branch: "proposal-delete-paths-cta-019e85",
    });
    expect(githubGet).toHaveBeenCalledWith(
      expect.objectContaining({ path: "repos/Acme/App/pulls/57" }),
    );
  });

  it("reads the PR from its id when the url is not a PR link", async () => {
    githubGet.mockResolvedValue("open\tfix-ci\tAcme/App\n");

    await expect(
      resolveProposalLanding(
        proposal({ source_ref: { ...PR_SOURCE, url: "https://example.com" } }),
      ),
    ).resolves.toEqual({ kind: "existing_branch", branch: "fix-ci" });
  });

  it("does not continue on a fork's branch", async () => {
    githubGet.mockResolvedValue("open\tpatch-1\tsomeone/App\n");

    await expect(
      resolveProposalLanding(proposal({ source_ref: PR_SOURCE })),
    ).resolves.toEqual({ kind: "new_branch" });
  });

  it("does not look up PRs from another repo", async () => {
    await resolveProposalLanding(
      proposal({
        source_ref: {
          ...PR_SOURCE,
          url: "https://github.com/Other/Repo/pull/3",
        },
      }),
    );

    expect(githubGet).not.toHaveBeenCalled();
  });

  it("prefers the branch the run named over the PR lookup", async () => {
    git.refs = ["refs/remotes/origin/fix-ci"];

    await expect(
      resolveProposalLanding(
        proposal({ cta: startCta("fix-ci"), source_ref: PR_SOURCE }),
      ),
    ).resolves.toEqual({ kind: "existing_branch", branch: "fix-ci" });
    expect(githubGet).not.toHaveBeenCalled();
  });
});
