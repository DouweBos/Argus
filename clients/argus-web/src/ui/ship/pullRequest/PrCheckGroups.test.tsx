// @vitest-environment jsdom
import type {
  CiCardRow,
  CiChecksCard,
  RemotePullRequestDetail,
} from "@argus/remote-protocol";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { capture } from "../../../telemetry/telemetry";
import { PrCheckGroups, prCheckWebUrl } from "./PrCheckGroups";
import { PrOverviewTab } from "./PrOverviewTab";

vi.mock("../../../telemetry/telemetry", () => ({ capture: vi.fn() }));

const card: { current?: CiChecksCard } = {};
vi.mock("../../transcript/useCiCard", () => ({
  useChecksCard: () => ({
    ref: { current: null },
    card: card.current,
    phase: "card",
    active: false,
    now: Date.parse("2026-12-16T12:10:00Z"),
  }),
}));

const row = (over: Partial<CiCardRow>): CiCardRow => ({
  id: over.name ?? "row",
  name: "test",
  status: "success",
  startedAt: null,
  completedAt: null,
  step: null,
  runId: null,
  jobId: null,
  url: null,
  description: null,
  workflow: null,
  event: null,
  ...over,
});

const ACTIONS = row({
  name: "test",
  status: "failure",
  runId: 11,
  jobId: 22,
  workflow: "CI",
  event: "pull_request",
  url: "https://github.com/me/app/actions/runs/11/job/22",
});
const PREVIEW = row({
  name: "deploy-preview",
  status: "success",
  url: "https://preview.example.dev/7",
  description: "Deploy ready",
});

const detail = {
  number: 7,
  title: "Fix login",
  repo: "me/app",
  url: "https://github.com/me/app/pull/7",
  author: "maya",
  body: "",
  state: "OPEN",
  is_draft: false,
  merged: false,
  mergeable: "MERGEABLE",
  head_ref: "fix-login",
  base_ref: "main",
  head_sha: "abc",
  additions: 1,
  deletions: 1,
  changed_files: 1,
  checks: [
    {
      name: "test",
      status: "COMPLETED",
      conclusion: "FAILURE",
      required: true,
      details_url: null,
    },
  ],
  comments: [],
  node_id: null,
  author_avatar_url: null,
  created_at: null,
  body_blocks: [],
  reactions: [],
  last_edited_by: null,
  last_edited_at: null,
  viewer_login: null,
  viewer_can_edit: false,
  review_decision: null,
  reviewers: [],
  assignees: [],
  participants: [],
  labels: [],
  linked_issues: [],
  stacked_on: [],
  stacked_by: [],
  commits: [],
  unresolved_threads: 0,
  head_ref_exists: true,
  last_visited_at: null,
  repo_root: null,
} as unknown as RemotePullRequestDetail;

const open = vi.fn();

beforeEach(() => {
  card.current = {
    repo: "me/app",
    number: 7,
    headSha: "abc",
    rows: [ACTIONS, PREVIEW],
    unavailable: null,
    sessionId: null,
  };
  vi.stubGlobal("open", open);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("pull request checks on the web", () => {
  it("unfolds the checks under the merge box's Checks cell and folds them again", () => {
    const noop = () => {};
    render(
      <PrOverviewTab
        detail={detail}
        lastVisit={null}
        hasControl={false}
        busy={false}
        draft=""
        onDraftChange={noop}
        onPost={noop}
        onVerdict={noop}
        onBypass={noop}
        onReact={noop}
        onQuote={noop}
        onOpenPullRequest={noop}
        onOpenIssue={noop}
        onCopyBranch={noop}
        description={{ save: noop }}
      />,
    );
    const cell = screen.getAllByRole("button", { name: /^Checks:/ })[0]!;
    expect(cell.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("1 failing check")).toBeNull();

    fireEvent.click(cell);
    expect(cell.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("1 failing check")).toBeTruthy();
    expect(screen.getByText("CI / test (pull_request)")).toBeTruthy();
    expect(screen.getByText("Required")).toBeTruthy();
    // Passed starts folded.
    expect(screen.getByText("1 successful check")).toBeTruthy();
    expect(screen.queryByText("deploy-preview")).toBeNull();
    expect(capture).toHaveBeenCalledWith("web_pull_request_checks_used", {
      action: "unfold",
      surface: "merge_box",
    });

    fireEvent.click(cell);
    expect(screen.queryByText("1 failing check")).toBeNull();
    expect(capture).toHaveBeenCalledWith("web_pull_request_checks_used", {
      action: "fold",
      surface: "merge_box",
    });
  });

  it("opens an Actions check's job on GitHub", () => {
    render(<PrCheckGroups detail={detail} surface="checks_tab" />);
    fireEvent.click(screen.getByText("CI / test (pull_request)"));
    expect(open).toHaveBeenCalledWith(
      "https://github.com/me/app/actions/runs/11/job/22",
      "_blank",
      "noopener,noreferrer",
    );
    expect(capture).toHaveBeenCalledWith("web_pull_request_checks_used", {
      action: "open_run",
      surface: "checks_tab",
    });
  });

  it("opens a check from outside Actions on its details page", () => {
    render(<PrCheckGroups detail={detail} surface="checks_tab" />);
    fireEvent.click(screen.getByText("1 successful check"));
    fireEvent.click(screen.getByText("deploy-preview"));
    expect(open).toHaveBeenCalledWith(
      "https://preview.example.dev/7",
      "_blank",
      "noopener,noreferrer",
    );
    expect(capture).toHaveBeenCalledWith("web_pull_request_checks_used", {
      action: "open_details",
      surface: "checks_tab",
    });
  });

  it("builds an Actions job's GitHub url from its run and job", () => {
    expect(prCheckWebUrl({ ...ACTIONS, url: null }, "me/app")).toBe(
      "https://github.com/me/app/actions/runs/11/job/22",
    );
    expect(
      prCheckWebUrl(row({ url: "javascript:alert(1)" }), "me/app"),
    ).toBeNull();
  });

  it("shows the pull request's own checks until the live read lands", () => {
    card.current = undefined;
    render(<PrCheckGroups detail={detail} surface="checks_tab" />);
    expect(screen.getByText("1 failing check")).toBeTruthy();
    expect(screen.getByText("Required")).toBeTruthy();
  });
});
