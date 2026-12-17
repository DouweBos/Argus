/**
 * Live chat cards for a GitHub Actions run and a pull request's checks, read by
 * `owner/repo` through the same shared, ETag-cached reads as the Actions tab.
 */

import type { Json } from "./actionsParse";
import type {
  CiCardRow,
  CiCardSource,
  CiCardUnavailable,
  CiChecksCard,
  CiJob,
  CiRunCard,
  CiStatus,
} from "@argus/remote-protocol";
import { appState } from "../../state";
import { repoRefs, repoRootForSlug } from "../codeHost/repos";
import { capture } from "../telemetry/telemetry";
import { getJson, type CiRepo } from "./actions";
import { arr, ciStatus, num, parseJob, parseRun, parsed } from "./actionsParse";
import { sessionDisplayPullRequest } from "./sessionPullRequests";

const ORDER: Record<CiStatus, number> = {
  failure: 0,
  in_progress: 1,
  queued: 2,
  cancelled: 3,
  success: 4,
  neutral: 5,
  skipped: 6,
};

const str = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;

/** Failed first, then running, queued, and the finished; stable within each. */
export function sortRows(rows: CiCardRow[]): CiCardRow[] {
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => ORDER[a.row.status] - ORDER[b.row.status] || a.i - b.i)
    .map(({ row }) => row);
}

/** A job as a card row: the step running now, or the one that failed. */
export function jobRow(job: CiJob): CiCardRow {
  const count = job.steps.length;
  const named = job.status === "failure" || job.status === "in_progress";
  const step = named
    ? job.steps.find((s) => s.status === job.status)
    : undefined;

  return {
    id: `job:${job.id}`,
    name: job.name,
    status: job.status,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    step: step ? { name: step.name, number: step.number, count } : null,
    runId: job.runId || null,
    jobId: job.id,
    url: job.url || null,
    description: null,
    workflow: null,
    event: null,
  };
}

/** A check run from outside Actions, or a commit status, as a card row. */
export function checkRunRow(raw: Json): CiCardRow | null {
  const id = num(raw.id);
  const name = str(raw.name);
  if (id === null || name === null) {
    return null;
  }
  const output = raw.output as Json | undefined;

  return {
    id: `check:${id}`,
    name,
    status: ciStatus(raw.status, raw.conclusion),
    startedAt: str(raw.started_at),
    completedAt: str(raw.completed_at),
    step: null,
    runId: null,
    jobId: null,
    url: str(raw.details_url) ?? str(raw.html_url),
    description: str(output?.title),
    workflow: null,
    event: null,
  };
}

export function statusRow(raw: Json): CiCardRow | null {
  const name = str(raw.context);
  if (name === null) {
    return null;
  }
  const state = raw.state;
  const STATUS: Record<string, CiStatus> = {
    success: "success",
    failure: "failure",
    error: "failure",
  };
  const status = STATUS[String(state)] ?? "queued";

  return {
    id: `status:${name}`,
    name,
    status,
    startedAt: str(raw.created_at),
    completedAt: status === "queued" ? null : str(raw.updated_at),
    step: null,
    runId: null,
    jobId: null,
    url: str(raw.target_url),
    description: str(raw.description),
    workflow: null,
    event: null,
  };
}

/** `…/actions/runs/<run>/job/<job>`: an Actions job's check run. */
export function actionsJobOf(
  raw: Json,
): { runId: number; jobId: number } | null {
  const app = raw.app as Json | undefined;
  const url = str(raw.details_url) ?? str(raw.html_url) ?? "";
  const m = /\/actions\/runs\/(\d+)\/job\/(\d+)/.exec(url);
  if (!m || (app && app.slug !== "github-actions")) {
    return null;
  }

  return { runId: Number(m[1]), jobId: Number(m[2]) };
}

/** What a failed read means for the card; anything else is rethrown. */
export function unavailableOf(e: unknown): CiCardUnavailable | null {
  const text = String(e);
  if (/not installed|not authenticated|gh auth login/i.test(text)) {
    return "no_gh";
  }
  if (/rate limit|HTTP 429/i.test(text)) {
    return "rate_limited";
  }
  if (/HTTP 404|Not Found|HTTP 403|HTTP 410|no run \d+/i.test(text)) {
    return "not_found";
  }

  return null;
}

async function repoOf(slug: string): Promise<CiRepo> {
  const root = await repoRootForSlug(slug);
  const ref = root
    ? (await repoRefs(root)).find(
        (r) => r.path.toLowerCase() === slug.toLowerCase(),
      )
    : undefined;

  return { host: ref?.host ?? "github.com", path: slug };
}

/**
 * The transcript's session when it is in this repository, else the project's
 * own session; null when no project has the repository.
 */
async function openIn(
  slug: string,
  sessionId: string | undefined,
): Promise<string | null> {
  const root = await repoRootForSlug(slug);
  if (!root) {
    return null;
  }
  const transcript = sessionId ? appState.sessions.get(sessionId) : undefined;
  if (transcript?.repo_root === root) {
    return transcript.id;
  }
  for (const s of appState.sessions.values()) {
    if (s.kind === "project_root" && s.repo_root === root) {
      return s.id;
    }
  }

  return null;
}

type CardKind = "pr_checks" | "run";
type Outcome = CiCardUnavailable | "failed" | "read";
const counted = new Set<string>();

/** Once per card per launch: is it used, and does it read. */
function countRead(
  kind: CardKind,
  key: string,
  source: CiCardSource,
  outcome: Outcome,
): void {
  const id = `${kind}:${key}:${source}`;
  if (counted.has(id)) {
    return;
  }
  counted.add(id);
  capture("ci_card_read", { kind, source, outcome });
}

/** `owner/repo` of a GitHub pull request URL. */
function slugOfPullUrl(url: string): string | null {
  const m = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/\d+/i.exec(url);

  return m ? m[1]! : null;
}

/** The named repository, else the session's GitHub repository. */
async function slugFor(
  repo: string | undefined,
  sessionId: string | undefined,
): Promise<string | null> {
  if (repo) {
    return repo;
  }
  const session = sessionId ? appState.sessions.get(sessionId) : undefined;
  if (!session) {
    return null;
  }
  const refs = (await repoRefs(session.repo_root)).filter(
    (r) => r.kind === "github",
  );

  return refs[0]?.path ?? null;
}

async function jobsOf(repo: CiRepo, runId: number): Promise<CiJob[]> {
  const json = await getJson(
    repo,
    `actions/runs/${runId}/jobs?filter=latest&per_page=100`,
  );

  return parsed(arr(json.jobs), parseJob);
}

export async function readRunCard(
  repoParam: string | undefined,
  runId: number,
  sessionId: string | undefined,
  source: CiCardSource,
): Promise<CiRunCard> {
  const slug = await slugFor(repoParam, sessionId);
  if (!slug) {
    countRead("run", `?#${runId}`, source, "not_found");

    return {
      repo: null,
      run: null,
      rows: [],
      unavailable: "not_found",
      sessionId: null,
    };
  }
  const key = `${slug.toLowerCase()}#${runId}`;
  const target = await openIn(slug, sessionId);
  const empty = { repo: slug, run: null, rows: [], sessionId: target };
  try {
    const repo = await repoOf(slug);
    const [runJson, jobs] = await Promise.all([
      getJson(repo, `actions/runs/${runId}`),
      jobsOf(repo, runId),
    ]);
    const run = parseRun(runJson);
    if (!run) {
      throw `GitHub returned no run ${runId}.`;
    }
    countRead("run", key, source, "read");

    return {
      repo: slug,
      run,
      rows: sortRows(jobs.map(jobRow)),
      unavailable: null,
      sessionId: target,
    };
  } catch (e) {
    const unavailable = unavailableOf(e);
    countRead("run", key, source, unavailable ?? "failed");
    if (!unavailable) {
      throw e;
    }

    return { ...empty, unavailable };
  }
}

/** The commit's workflow runs by id, for each job's `Workflow / Job (event)`. */
async function runsOn(
  repo: CiRepo,
  sha: string,
): Promise<Map<number, { workflow: string; event: string }>> {
  const json = await getJson(repo, `actions/runs?head_sha=${sha}&per_page=100`);

  return new Map(
    parsed(arr(json.workflow_runs), parseRun).map((r) => [
      r.id,
      { workflow: r.workflowName, event: r.event },
    ]),
  );
}

/** Check runs and statuses on a commit, Actions jobs read through their runs. */
async function checkRows(repo: CiRepo, sha: string): Promise<CiCardRow[]> {
  const [checks, status, named] = await Promise.all([
    getJson(repo, `commits/${sha}/check-runs?per_page=100`),
    getJson(repo, `commits/${sha}/status?per_page=100`),
    runsOn(repo, sha),
  ]);
  const runs = arr(checks.check_runs);
  const runIds = [
    ...new Set(runs.flatMap((raw) => actionsJobOf(raw)?.runId ?? [])),
  ];
  const jobs = new Map(
    (await Promise.all(runIds.map((id) => jobsOf(repo, id))))
      .flat()
      .map((j) => [j.id, j]),
  );
  const rows: CiCardRow[] = [];
  for (const raw of runs) {
    const ids = actionsJobOf(raw);
    const job = ids ? jobs.get(ids.jobId) : undefined;
    const row = job ? jobRow(job) : checkRunRow(raw);
    if (row) {
      const run = ids ? named.get(ids.runId) : undefined;
      rows.push({
        ...row,
        ...(ids && !job ? { runId: ids.runId, jobId: ids.jobId } : {}),
        workflow: run?.workflow || null,
        event: run?.event || null,
      });
    }
  }
  rows.push(...parsed(arr(status.statuses), statusRow));

  return sortRows(rows);
}

export async function readChecksCard(
  repoParam: string | undefined,
  numberParam: number | undefined,
  sessionId: string | undefined,
  source: CiCardSource,
): Promise<CiChecksCard> {
  const own =
    numberParam === undefined && sessionId
      ? sessionDisplayPullRequest(sessionId)
      : null;
  const slug =
    repoParam ??
    (own ? slugOfPullUrl(own.url) : null) ??
    (await slugFor(undefined, sessionId));
  const number = numberParam ?? own?.number ?? null;
  if (!slug || number === null) {
    countRead("pr_checks", `${slug ?? "?"}#?`, source, "not_found");

    return {
      repo: slug,
      number,
      headSha: null,
      rows: [],
      unavailable: "not_found",
      sessionId: null,
    };
  }
  const key = `${slug.toLowerCase()}#${number}`;
  const target = await openIn(slug, sessionId);
  try {
    const repo = await repoOf(slug);
    const pull = await getJson(repo, `pulls/${number}`);
    const headSha = str((pull.head as Json | undefined)?.sha);
    if (!headSha) {
      throw `GitHub returned no pull request ${number}.`;
    }
    const rows = await checkRows(repo, headSha);
    countRead("pr_checks", key, source, "read");

    return {
      repo: slug,
      number,
      headSha,
      rows,
      unavailable: null,
      sessionId: target,
    };
  } catch (e) {
    const unavailable = unavailableOf(e);
    countRead("pr_checks", key, source, unavailable ?? "failed");
    if (!unavailable) {
      throw e;
    }

    return {
      repo: slug,
      number,
      headSha: null,
      rows: [],
      unavailable,
      sessionId: target,
    };
  }
}

/** Test-only. */
export function resetCardCounts(): void {
  counted.clear();
}
