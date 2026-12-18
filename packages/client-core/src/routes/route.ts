/**
 * The route codec behind `docs/routing.md`: parse a path into a
 * {@link ParsedRoute}, build one back, and reduce it to a pattern telemetry
 * may see. Pure, so the desktop renderer and the web client share it; the
 * Swift twin is `ArgusRoute+Path` in ArgusCore.
 *
 * Every URL may carry `?host=<hostId>` naming the machine the view reads
 * from; {@link LOCAL_HOST_ID} when absent.
 */

import type { UsageRange } from "@argus/remote-protocol";
import {
  type DesignRouteFields,
  designPathname,
  designRouteFields,
} from "./design";

export type HostId = string;

/**
 * Reserved id for the machine the client runs on. Never issued as a device id
 * by a host (those are uuids), so it can't collide with a paired host's id.
 */
export const LOCAL_HOST_ID = "local";

export type AppView =
  | "agents"
  | "archived-sessions"
  | "assistant"
  | "automations"
  | "design"
  | "devices"
  | "home"
  | "inbox"
  | "issues"
  | "notifications"
  | "pull-request-detail"
  | "pull-requests"
  | "runtimes"
  | "session"
  | "teammates"
  | "usage";

export type SessionPanel = "agents" | "git" | "home";

export type GitSubView =
  | "bisect"
  | "blame"
  | "branch"
  | "branches-review"
  | "branches"
  | "compare"
  | "conflicts"
  | "history"
  | "hooks"
  | "interactive-rebase"
  | "pull-requests"
  | "reflog"
  | "settings"
  | "stashes"
  | "submodules"
  | "tags"
  | "working";

const VALID_GIT_SUB_VIEWS: GitSubView[] = [
  "bisect",
  "blame",
  "branch",
  "branches",
  "branches-review",
  "compare",
  "conflicts",
  "history",
  "hooks",
  "interactive-rebase",
  "pull-requests",
  "reflog",
  "settings",
  "stashes",
  "submodules",
  "tags",
  "working",
];

/** Tabs of the usage screen. `limits` is the default and owns bare `/usage`. */
export type UsageTab = "cost" | "limits" | "tokens";

const VALID_USAGE_TABS: UsageTab[] = ["cost", "limits", "tokens"];

export type { UsageRange };

/** Time window of the cost and tokens tabs; `30d` owns the bare URL. */
export const DEFAULT_USAGE_RANGE: UsageRange = "30d";

const VALID_USAGE_RANGES: UsageRange[] = ["24h", "7d", "30d", "90d"];

/** A model of the usage summary: `/usage/:tab/models/:runner/:model`. */
export interface UsageModelRef {
  runner: string;
  model: string;
}

/** A teammate's pages: `/teammates/:id[/threads/:threadId|/profile|/duties|/memory]`. */
export type TeammatePage = "chat" | "duties" | "memory" | "profile";

export interface PullRequestRef {
  number: number;
  /** Every group above the project on GitLab (`group/sub`); the account on GitHub. */
  owner: string;
  repo: string;
  /** `/guide`: the Guide tab, the one tab with a route of its own. */
  guide?: boolean;
  /** `?tab=`: the Commits, Checks or Files tab; absent is the Overview. */
  tab?: PullRequestTab;
  /** `?tab=checks&run=&job=`: a check's Actions run, and its job, open on the Checks tab. */
  run?: number;
  job?: number;
}

/** A pull request screen's tabs besides the Overview and the Guide. */
export type PullRequestTab = "checks" | "commits" | "files";

/** An automation's settings pages, after its Overview: `/automations/:automationId/:section`. */
export type AutomationSection =
  | "behaviour"
  | "instructions"
  | "memory"
  | "schedule"
  | "scope";

export const AUTOMATION_SECTIONS: readonly AutomationSection[] = [
  "instructions",
  "schedule",
  "scope",
  "behaviour",
  "memory",
];

/** Older segments open the page that now holds them, as ArgusCore's `AutomationSection(segment:)`. */
const AUTOMATION_SECTION_ALIASES = new Map<string, AutomationSection>([
  ["general", "instructions"],
  ["playbook", "instructions"],
  ["trigger", "schedule"],
  ["start", "schedule"],
  ["projects", "scope"],
  ["sources", "scope"],
  ["autonomy", "behaviour"],
  ["model", "behaviour"],
  ["reporting", "behaviour"],
]);

/** The page a path segment names, old names included; null when none. */
export function automationSectionFromSegment(
  segment: string | undefined,
): AutomationSection | null {
  if (!segment) {
    return null;
  }

  return (
    AUTOMATION_SECTIONS.find((s) => s === segment) ??
    AUTOMATION_SECTION_ALIASES.get(segment) ??
    null
  );
}

const PULL_REQUEST_TABS: readonly PullRequestTab[] = [
  "checks",
  "commits",
  "files",
];

/** `?tab=`'s value, when it names a tab. */
export function pullRequestTab(raw: string | null): PullRequestTab | null {
  return PULL_REQUEST_TABS.find((t) => t === raw) ?? null;
}

export interface ParsedRoute extends DesignRouteFields {
  /**
   * The agent tab `/sessions/:sessionId/agents/:agentId` is focused on. Only
   * meaningful when view === "session" and panel === "agents".
   */
  agentId: string | null;
  /** Which automation is open. Only meaningful when view === "automations". */
  automationId: string | null;
  /**
   * The ad-hoc surface at `/automations/quick`. Ad-hoc runs have no automation
   * to hang off, so they get their own segment rather than borrowing the
   * synthetic id the host runs them under.
   */
  automationQuick: boolean;
  /** `/automations/upcoming`: every scheduled automation and duty's next run. */
  automationUpcoming: boolean;
  /** Which run of that automation is open, if any. */
  automationRunId: string | null;
  /** Which settings page of that automation is open; null is its Overview. */
  automationSection: AutomationSection | null;
  /**
   * Trailing ref name for ref-scoped git sub-views. When `gitView` is
   * `"branches"` or `"tags"` the URL may carry an additional segment naming
   * a specific branch/tag (e.g. `/git/branches/feature%2Ffoo`). Drives the
   * single-selection model in the git sidebar — the highlighted item is the
   * one whose route exactly matches `gitView` + `gitRefName`.
   */
  gitRefName: string | null;
  /** Sub-view inside the git panel (working/branches/history/…). */
  gitView: GitSubView | null;
  /**
   * Which attached host the view reads from. `?host=<id>` in the URL;
   * `LOCAL_HOST_ID` (this Mac) when absent. Two hosts may hold a project at
   * the same path, so screens that are not pinned to a session read this to
   * know whose projects, devices and agents they are showing.
   */
  hostId: HostId;
  /** `?q=` of `/issues/search`: the term searched across the whole workspace. */
  issueQuery: string | null;
  /** The issue open over the Issues screen (`STR-123`), if any. */
  issueRef: string | null;
  /** Whose issues the Issues screen lists. Only meaningful when view=issues. */
  issueScope: IssueScope;
  /** Session panel (agents/git/home). Only meaningful when view=session. */
  panel: SessionPanel;
  /** Identifies which PR to show when view === "pull-request-detail". */
  pr: PullRequestRef | null;
  /** Which proposal is open. Only meaningful when view === "inbox". */
  proposalId: string | null;
  sessionId: string | null;
  /** `/teammates/gallery`: the starting teammates. */
  teammateGallery: boolean;
  /** Which teammate is open. Only meaningful when view === "teammates". */
  teammateId: string | null;
  /** Its page; null on the list and the gallery. */
  teammatePage: TeammatePage | null;
  /** `?message=` of a thread: the message to scroll to once it has loaded. */
  teammateMessageId: string | null;
  /** The conversation `/threads/:threadId` names; null opens the newest. */
  teammateThreadId: string | null;
  /** The model open on the cost or tokens tab, if any. */
  usageModel: UsageModelRef | null;
  /** `/usage/prices`: the model price editor. */
  usagePrices: boolean;
  /** `?range=` of the cost and tokens tabs; null everywhere else. */
  usageRange: UsageRange | null;
  /** Which usage tab is open. Only meaningful when view === "usage". */
  usageTab: UsageTab | null;
  view: AppView;
}

const VALID_PANELS: SessionPanel[] = ["agents", "git", "home"];

/** `search` lists `?q=` results from the whole workspace instead of your issues. */
export type IssueScope = "assigned" | "created" | "search" | "subscribed";
const ISSUE_SCOPES: IssueScope[] = [
  "assigned",
  "created",
  "search",
  "subscribed",
];

/** `/issues[/<scope>][/<IDENTIFIER>]` — the bare path is your assigned issues. */
function issueRouteFields(pathname: string): {
  issueRef: string | null;
  issueScope: IssueScope;
} {
  const [first, second, third] = pathname.split("/").filter(Boolean);
  if (first !== "issues") {
    return { issueRef: null, issueScope: "assigned" };
  }
  const scope = ISSUE_SCOPES.find((s) => s === second);

  return {
    issueScope: scope ?? "assigned",
    issueRef: scope ? (third ?? null) : (second ?? null),
  };
}

function issueQueryFor(pathname: string, raw: string | null): string | null {
  const term = raw?.trim();

  const [first, second] = pathname.split("/").filter(Boolean);

  return first === "issues" && second === "search" && term ? term : null;
}

/**
 * Parse a URL (pathname, optionally with a query string) into a normalised
 * route descriptor. `?host=` names the attached host the view reads from.
 */
export function parseRoute(url: string): ParsedRoute {
  const queryAt = url.indexOf("?");
  const pathname = queryAt === -1 ? url : url.slice(0, queryAt);
  const search = queryAt === -1 ? "" : url.slice(queryAt + 1);
  const params = new URLSearchParams(search);
  const hostId = params.get("host");
  const parsed = parsePathname(pathname);
  const tab = pullRequestTab(params.get("tab"));
  const run = tab === "checks" ? positiveInt(params.get("run")) : undefined;
  const job = run ? positiveInt(params.get("job")) : undefined;
  const route =
    parsed.pr && !parsed.pr.guide && tab
      ? {
          ...parsed,
          pr: {
            ...parsed.pr,
            tab,
            ...(run ? { run } : {}),
            ...(job ? { job } : {}),
          },
        }
      : parsed;

  return {
    ...route,
    ...issueRouteFields(pathname),
    issueQuery: issueQueryFor(pathname, params.get("q")),
    ...designRouteFields(pathname, params),
    hostId: hostId && hostId.length > 0 ? hostId : LOCAL_HOST_ID,
    teammateMessageId: route.teammateThreadId
      ? params.get("message") || null
      : null,
    usageRange: usageRangeFor(route.usageTab, params.get("range")),
  };
}

/** Fields `parsePathname` leaves to the query and sub-route helpers. */
type NonPathFields =
  | keyof DesignRouteFields
  | "hostId"
  | "issueQuery"
  | "issueRef"
  | "issueScope"
  | "teammateMessageId"
  | "usageRange";

function usageRangeFor(
  tab: UsageTab | null,
  raw: string | null,
): UsageRange | null {
  if (tab !== "cost" && tab !== "tokens") {
    return null;
  }

  return VALID_USAGE_RANGES.find((r) => r === raw) ?? DEFAULT_USAGE_RANGE;
}

function parsePathname(pathname: string): Omit<ParsedRoute, NonPathFields> {
  const clean = pathname.replace(/\/+$/, "") || "/";
  const segments = clean.split("/").filter(Boolean);

  if (segments.length === 0) {
    return emptyRoute("home");
  }

  if (segments[0] === "automations") {
    const quick = segments[1] === "quick";
    const upcoming = segments[1] === "upcoming" && segments.length === 2;
    const automationId =
      !quick && !upcoming && segments[1] ? decodeSegment(segments[1]) : null;
    const runId =
      (quick || automationId) && segments[2] === "runs" && segments[3]
        ? decodeSegment(segments[3])
        : null;
    const section =
      automationId && !quick && segments.length === 3
        ? automationSectionFromSegment(segments[2])
        : null;

    return {
      ...emptyRoute("automations"),
      automationId,
      automationQuick: quick,
      automationUpcoming: upcoming,
      automationRunId: runId,
      automationSection: section,
    };
  }

  if (segments[0] === "teammates") {
    return { ...emptyRoute("teammates"), ...teammateRouteFields(segments) };
  }

  if (segments[0] === "inbox") {
    const proposalId =
      segments[1] === "proposals" && segments[2]
        ? decodeSegment(segments[2])
        : null;

    return { ...emptyRoute("inbox"), proposalId };
  }

  if (segments[0] === "usage") {
    if (segments[1] === "prices") {
      return { ...emptyRoute("usage"), usagePrices: true };
    }
    const candidate = segments[1] as UsageTab | undefined;
    const usageTab =
      candidate && VALID_USAGE_TABS.includes(candidate) ? candidate : "limits";
    const usageModel =
      usageTab !== "limits" &&
      segments[2] === "models" &&
      segments[3] &&
      segments[4]
        ? {
            runner: decodeSegment(segments[3]),
            model: decodeSegment(segments[4]),
          }
        : null;

    return { ...emptyRoute("usage"), usageTab, usageModel };
  }

  if (
    segments[0] === "sessions" &&
    segments[1] === "archived" &&
    !segments[2]
  ) {
    return emptyRoute("archived-sessions");
  }
  if (segments[0] === "sessions" && segments[1]) {
    const panel = (segments[2] ?? "home") as SessionPanel;
    const validPanel: SessionPanel = VALID_PANELS.includes(panel)
      ? panel
      : "home";
    let gitView: GitSubView | null = null;
    let gitRefName: string | null = null;
    if (validPanel === "git" && segments[3]) {
      const candidate = segments[3] as GitSubView;
      if (VALID_GIT_SUB_VIEWS.includes(candidate)) {
        gitView = candidate;
        // Ref-scoped sub-views carry an additional URL segment naming the
        // selected branch/tag. Anything else past segments[3] is ignored.
        if ((gitView === "branches" || gitView === "tags") && segments[4]) {
          try {
            gitRefName = decodeURIComponent(segments[4]);
          } catch {
            gitRefName = segments[4];
          }
        }
      }
    }

    return {
      ...emptyRoute("session"),
      agentId:
        validPanel === "agents" && segments[3]
          ? decodeSegment(segments[3])
          : null,
      sessionId: segments[1],
      panel: validPanel,
      gitView,
      gitRefName,
    };
  }

  if (segments[0] === "pull-requests" && segments.length >= 4) {
    const guide = segments[segments.length - 1] === "guide";
    const parts = guide ? segments.slice(1, -1) : segments.slice(1);
    const number = Number(parts[parts.length - 1]);
    if (parts.length >= 3 && Number.isInteger(number) && number > 0) {
      return {
        ...emptyRoute("pull-request-detail"),
        pr: {
          owner: parts.slice(0, -2).map(decodeSegment).join("/"),
          repo: decodeSegment(parts[parts.length - 2]),
          number,
          ...(guide ? { guide } : {}),
        },
      };
    }
  }

  if (
    segments[0] === "agents" ||
    segments[0] === "assistant" ||
    segments[0] === "design" ||
    segments[0] === "devices" ||
    segments[0] === "issues" ||
    segments[0] === "notifications" ||
    segments[0] === "pull-requests" ||
    segments[0] === "runtimes"
  ) {
    return emptyRoute(segments[0] as AppView);
  }

  return emptyRoute("home");
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function emptyRoute(view: AppView): Omit<ParsedRoute, NonPathFields> {
  return {
    view,
    agentId: null,
    automationId: null,
    automationQuick: false,
    automationUpcoming: false,
    automationRunId: null,
    automationSection: null,
    sessionId: null,
    panel: "agents",
    gitView: null,
    gitRefName: null,
    proposalId: null,
    pr: null,
    teammateGallery: false,
    teammateId: null,
    teammatePage: null,
    teammateThreadId: null,
    usageModel: null,
    usagePrices: false,
    usageTab: null,
  };
}

const TEAMMATE_PAGES: TeammatePage[] = ["duties", "memory", "profile"];

/** An unknown page opens the teammate's conversation, its nearest parent. */
function teammateRouteFields(
  segments: string[],
): Pick<
  ParsedRoute,
  "teammateGallery" | "teammateId" | "teammatePage" | "teammateThreadId"
> {
  const [, id, page, threadId] = segments;
  if (!id || id === "gallery") {
    return {
      teammateGallery: id === "gallery",
      teammateId: null,
      teammatePage: null,
      teammateThreadId: null,
    };
  }
  const named = TEAMMATE_PAGES.find((p) => p === page);

  return {
    teammateGallery: false,
    teammateId: decodeSegment(id),
    teammatePage: named ?? "chat",
    teammateThreadId:
      page === "threads" && threadId ? decodeSegment(threadId) : null,
  };
}

/**
 * Sanitised route template for the current pathname — never contains IDs,
 * names, or any other dynamic segment that could leak project / session /
 * repo identifiers into telemetry.
 *
 * Example: `/sessions/abc-123/git` → `/sessions/:sessionId/git`.
 */
export function routePattern(pathname: string): string {
  const route = parseRoute(pathname);
  switch (route.view) {
    case "home":
      return "/";
    case "automations":
      if (route.automationUpcoming) {
        return "/automations/upcoming";
      }
      if (route.automationQuick) {
        return route.automationRunId
          ? "/automations/quick/runs/:runId"
          : "/automations/quick";
      }
      if (route.automationId && route.automationRunId) {
        return "/automations/:automationId/runs/:runId";
      }
      if (route.automationId && route.automationSection) {
        return "/automations/:automationId/:section";
      }

      return route.automationId ? "/automations/:automationId" : "/automations";
    case "inbox":
      return route.proposalId ? "/inbox/proposals/:proposalId" : "/inbox";
    case "teammates":
      return teammatePattern(route);
    case "usage":
      if (route.usagePrices) {
        return "/usage/prices";
      }

      return route.usageModel
        ? `${usagePathname(route.usageTab)}/models/:runner/:model`
        : usagePathname(route.usageTab);
    case "design":
      return "/design";
    case "issues": {
      const { issueRef, issueScope } = route;
      const base =
        issueScope === "assigned" ? "/issues" : `/issues/${issueScope}`;

      return issueRef ? `${base}/:issue` : base;
    }
    case "agents":
    case "assistant":
    case "devices":
    case "notifications":
    case "pull-requests":
    case "runtimes":
      return `/${route.view}`;
    case "archived-sessions":
      return "/sessions/archived";
    case "session":
      return route.panel === "home"
        ? "/sessions/:sessionId"
        : `/sessions/:sessionId/${route.panel}`;
    case "pull-request-detail":
      return route.pr?.guide
        ? "/pull-requests/:owner/:repo/:number/guide"
        : "/pull-requests/:owner/:repo/:number";
  }
}

function teammatePattern(route: ParsedRoute): string {
  if (route.teammateGallery) {
    return "/teammates/gallery";
  }
  if (!route.teammateId) {
    return "/teammates";
  }
  if (route.teammatePage && route.teammatePage !== "chat") {
    return `/teammates/:teammateId/${route.teammatePage}`;
  }

  return route.teammateThreadId
    ? "/teammates/:teammateId/threads/:threadId"
    : "/teammates/:teammateId";
}

/**
 * Build a URL for a given route descriptor, including `?host=` when the view
 * reads from a machine other than this one.
 */
export function routeToPath(route: Partial<ParsedRoute>): string {
  return withHostParam(routePathname(route), route.hostId);
}

/** Append the focused host to a path, leaving any existing query intact. */
export function withHostParam(path: string, hostId?: HostId): string {
  if (!hostId || hostId === LOCAL_HOST_ID) {
    return path;
  }

  return `${path}${path.includes("?") ? "&" : "?"}host=${encodeURIComponent(hostId)}`;
}

function routePathname(route: Partial<ParsedRoute>): string {
  if (route.view === "session" && route.sessionId) {
    const panel =
      route.panel && route.panel !== "home" ? `/${route.panel}` : "";
    const gitView =
      route.panel === "git" && route.gitView ? `/${route.gitView}` : "";
    const gitRef =
      route.panel === "git" &&
      (route.gitView === "branches" || route.gitView === "tags") &&
      route.gitRefName
        ? `/${encodeURIComponent(route.gitRefName)}`
        : "";

    const agent =
      route.panel === "agents" && route.agentId
        ? `/${encodeURIComponent(route.agentId)}`
        : "";

    return `/sessions/${route.sessionId}${panel}${agent}${gitView}${gitRef}`;
  }
  if (route.view === "automations") {
    if (route.automationUpcoming) {
      return "/automations/upcoming";
    }
    if (route.automationQuick) {
      return route.automationRunId
        ? `/automations/quick/runs/${encodeURIComponent(route.automationRunId)}`
        : "/automations/quick";
    }
    if (!route.automationId) {
      return "/automations";
    }
    const base = `/automations/${encodeURIComponent(route.automationId)}`;

    if (route.automationRunId) {
      return `${base}/runs/${encodeURIComponent(route.automationRunId)}`;
    }

    return route.automationSection
      ? `${base}/${route.automationSection}`
      : base;
  }
  if (route.view === "pull-request-detail" && route.pr) {
    return pullRequestPath(route.pr);
  }
  if (route.view === "teammates") {
    return teammatePathname(route);
  }
  if (route.view === "inbox") {
    return route.proposalId
      ? `/inbox/proposals/${encodeURIComponent(route.proposalId)}`
      : "/inbox";
  }
  if (route.view === "usage") {
    if (route.usagePrices) {
      return "/usage/prices";
    }
    const model =
      route.usageModel &&
      (route.usageTab === "cost" || route.usageTab === "tokens")
        ? `/models/${encodeURIComponent(route.usageModel.runner)}/${encodeURIComponent(route.usageModel.model)}`
        : "";
    const path = `${usagePathname(route.usageTab)}${model}`;
    const range = usageRangeFor(
      route.usageTab ?? null,
      route.usageRange ?? null,
    );

    return range && range !== DEFAULT_USAGE_RANGE
      ? `${path}?range=${range}`
      : path;
  }
  if (route.view === "design") {
    return designPathname(route);
  }
  if (route.view === "issues") {
    const scope = route.issueScope ?? "assigned";
    const base = scope === "assigned" ? "/issues" : `/issues/${scope}`;

    const path = route.issueRef
      ? `${base}/${encodeURIComponent(route.issueRef)}`
      : base;
    const term = route.issueQuery?.trim();

    return term ? `${path}?q=${encodeURIComponent(term)}` : path;
  }
  if (route.view === "archived-sessions") {
    return "/sessions/archived";
  }
  if (
    route.view === "agents" ||
    route.view === "assistant" ||
    route.view === "devices" ||
    route.view === "notifications" ||
    route.view === "pull-requests" ||
    route.view === "runtimes"
  ) {
    return `/${route.view}`;
  }

  return "/";
}

function teammatePathname(route: Partial<ParsedRoute>): string {
  if (route.teammateGallery) {
    return "/teammates/gallery";
  }
  if (!route.teammateId) {
    return "/teammates";
  }
  const base = `/teammates/${encodeURIComponent(route.teammateId)}`;
  if (route.teammatePage && route.teammatePage !== "chat") {
    return `${base}/${route.teammatePage}`;
  }

  if (!route.teammateThreadId) {
    return base;
  }
  const thread = `${base}/threads/${encodeURIComponent(route.teammateThreadId)}`;

  return route.teammateMessageId
    ? `${thread}?message=${encodeURIComponent(route.teammateMessageId)}`
    : thread;
}

/** The default tab keeps the bare `/usage` URL; the rest get a segment. */
function usagePathname(tab: UsageTab | null | undefined): string {
  return !tab || tab === "limits" ? "/usage" : `/usage/${tab}`;
}

/** `/pull-requests/group/sub/project/12[/guide]`: a nested owner keeps its slashes. */
export function pullRequestPath(pr: PullRequestRef): string {
  const owner = pr.owner.split("/").map(encodeURIComponent).join("/");
  const base = `/pull-requests/${owner}/${encodeURIComponent(pr.repo)}/${pr.number}`;

  if (pr.guide) {
    return `${base}/guide`;
  }

  if (!pr.tab) {
    return base;
  }
  const run =
    pr.tab === "checks" && pr.run
      ? `&run=${pr.run}${pr.job ? `&job=${pr.job}` : ""}`
      : "";

  return `${base}?tab=${pr.tab}${run}`;
}

function positiveInt(raw: string | null): number | undefined {
  const n = Number(raw);

  return raw && Number.isInteger(n) && n > 0 ? n : undefined;
}
