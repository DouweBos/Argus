import { beforeEach, describe, expect, it, vi } from "vitest";

const glabGraphql = vi.fn();
vi.mock("./glab", () => ({
  glabGraphql: (...args: unknown[]) => glabGraphql(...args),
}));

const { fetchMrReferences, referencesQuery } = await import("./mrReferences");
const ref = { kind: "gitlab" as const, host: "gitlab.com", path: "acme/luma" };

describe("fetchMrReferences", () => {
  beforeEach(() => {
    glabGraphql.mockReset();
  });

  it("asks for issues and merge requests by iid in one query", () => {
    expect(referencesQuery([7], [12])).toContain(
      'i7: issue(iid: "7") { title state webUrl } m12: mergeRequest(iid: "12")',
    );
  });

  it("resolves #issues and !merge requests separately", async () => {
    glabGraphql.mockResolvedValue({
      project: {
        i7: { title: "Crash", state: "closed", webUrl: "https://g/i/7" },
        m7: {
          title: "Fix crash",
          state: "merged",
          draft: false,
          webUrl: "https://g/m/7",
        },
      },
    });
    const out = await fetchMrReferences(ref, [7], [7]);
    expect(out.numbers.get(7)).toMatchObject({
      kind: "issue",
      state: "CLOSED",
    });
    expect(out.mergeRequests.get(7)).toMatchObject({
      kind: "pull_request",
      state: "MERGED",
    });
  });

  it("leaves everything plain when GitLab can't be asked", async () => {
    glabGraphql.mockRejectedValue(new Error("offline"));
    const out = await fetchMrReferences(ref, [1], [2]);
    expect(out.numbers.size + out.mergeRequests.size).toBe(0);
  });

  it("asks nothing without references", async () => {
    await fetchMrReferences(ref, [], []);
    expect(glabGraphql).not.toHaveBeenCalled();
  });
});
