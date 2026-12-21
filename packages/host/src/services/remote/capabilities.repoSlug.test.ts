/**
 * A device may only address repositories a registered project has as a remote,
 * so the host's `gh` login isn't a window onto every repository it can see.
 */

import type { GatewayContext } from "./capabilities";
import type * as GithubRemote from "./githubRemote";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
vi.mock("../codeHost/repos", () => ({
  repoRootForSlug: vi.fn(async (slug: string) =>
    slug === "me/app" ? "/repo/app" : null,
  ),
}));
vi.mock("./githubRemote", async (orig) => ({
  ...(await orig<typeof GithubRemote>()),
  remotePullRequest: vi.fn(async () => ({ pull_request: {} })),
  remotePullRequestDiff: vi.fn(async () => ({ diff: "" })),
}));

const { dispatch } = await import("./capabilities");
const githubRemote = await import("./githubRemote");

function makeCtx(console = false): GatewayContext {
  return {
    device: {
      device_id: "dev-1",
      label: "Phone",
      dev_static_pub: "",
      capabilities: ["monitor"],
      created_at: 0,
      last_seen: null,
    },
    connectionId: "conn-1",
    outstandingPermissions: new Set(),
    ...(console ? { console: true } : {}),
  };
}

describe("repositories a device may read", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads a pull request in a registered project's repository", async () => {
    await dispatch(
      "github.pull_request",
      { repo: "me/app", number: 1 },
      makeCtx(),
    );

    expect(githubRemote.remotePullRequest).toHaveBeenCalled();
  });

  it("refuses a repository no project has", async () => {
    await expect(
      dispatch(
        "github.pull_request",
        { repo: "other/private", number: 1 },
        makeCtx(),
      ),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      dispatch(
        "github.pull_request_diff",
        { repo: "other/private", number: 1 },
        makeCtx(),
      ),
    ).rejects.toMatchObject({ code: "not_found" });

    expect(githubRemote.remotePullRequest).not.toHaveBeenCalled();
    expect(githubRemote.remotePullRequestDiff).not.toHaveBeenCalled();
  });

  it("lets the app on this machine open any repository", async () => {
    await dispatch(
      "github.pull_request",
      { repo: "other/private", number: 1 },
      makeCtx(true),
    );

    expect(githubRemote.remotePullRequest).toHaveBeenCalled();
  });
});
