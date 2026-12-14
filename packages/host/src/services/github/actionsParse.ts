/** GitHub Actions REST JSON into the wire's CI models. */

import type {
  CiAnnotation,
  CiArtifact,
  CiJob,
  CiRun,
  CiRunQuery,
  CiStatus,
  CiStep,
  CiWorkflow,
} from "@argus/remote-protocol";

export type Json = Record<string, unknown>;

const str = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 ? v : null;
export const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
export const arr = (v: unknown): Json[] =>
  Array.isArray(v)
    ? v.filter((x): x is Json => !!x && typeof x === "object")
    : [];

/** GitHub splits state into `status` and, once completed, `conclusion`. */
export function ciStatus(status: unknown, conclusion: unknown): CiStatus {
  switch (status) {
    case "in_progress":
      return "in_progress";
    case "queued":
    case "waiting":
    case "requested":
    case "pending":
      return "queued";
  }
  switch (conclusion) {
    case "success":
      return "success";
    case "failure":
    case "timed_out":
    case "startup_failure":
      return "failure";
    case "cancelled":
      return "cancelled";
    case "skipped":
      return "skipped";
    default:
      return "neutral";
  }
}

export function parseWorkflow(raw: Json): CiWorkflow | null {
  const id = num(raw.id);
  const name = str(raw.name);
  if (id === null || name === null) {
    return null;
  }

  return {
    id,
    name,
    path: str(raw.path) ?? "",
    enabled: raw.state === "active",
  };
}

export function parseRun(raw: Json): CiRun | null {
  const id = num(raw.id);
  if (id === null) {
    return null;
  }
  const name = str(raw.name) ?? "";
  const actor = (raw.triggering_actor ?? raw.actor) as Json | null | undefined;
  const createdAt = str(raw.created_at) ?? "";

  return {
    id,
    number: num(raw.run_number) ?? 0,
    attempt: num(raw.run_attempt) ?? 1,
    title: str(raw.display_title) ?? name,
    workflowId: num(raw.workflow_id) ?? 0,
    workflowName: name,
    // Runs of reusable workflows report `path@ref`.
    workflowPath: (str(raw.path) ?? "").split("@")[0]!,
    event: str(raw.event) ?? "",
    branch: str(raw.head_branch),
    headSha: str(raw.head_sha) ?? "",
    status: ciStatus(raw.status, raw.conclusion),
    actor: str(actor?.login) ?? "",
    createdAt,
    updatedAt: str(raw.updated_at) ?? createdAt,
    startedAt: str(raw.run_started_at),
    url: str(raw.html_url) ?? "",
  };
}

function parseStep(raw: Json): CiStep | null {
  const number = num(raw.number);
  if (number === null) {
    return null;
  }

  return {
    number,
    name: str(raw.name) ?? "",
    status: ciStatus(raw.status, raw.conclusion),
    startedAt: str(raw.started_at),
    completedAt: str(raw.completed_at),
  };
}

export function parseJob(raw: Json): CiJob | null {
  const id = num(raw.id);
  if (id === null) {
    return null;
  }

  return {
    id,
    runId: num(raw.run_id) ?? 0,
    name: str(raw.name) ?? "",
    status: ciStatus(raw.status, raw.conclusion),
    startedAt: str(raw.started_at),
    completedAt: str(raw.completed_at),
    steps: arr(raw.steps)
      .map(parseStep)
      .filter((s): s is CiStep => s !== null)
      .sort((a, b) => a.number - b.number),
    url: str(raw.html_url) ?? "",
  };
}

export function parseAnnotation(raw: Json): CiAnnotation | null {
  const message = str(raw.message);
  if (message === null) {
    return null;
  }
  const level =
    raw.annotation_level === "failure" || raw.annotation_level === "warning"
      ? raw.annotation_level
      : "notice";
  // Notes about the job itself point at `.github`, which isn't a file.
  const rawPath = str(raw.path);
  const path = rawPath === ".github" ? null : rawPath;

  return {
    level,
    title: str(raw.title),
    message,
    path,
    line: path === null ? null : num(raw.start_line),
  };
}

export function parseArtifact(raw: Json): CiArtifact | null {
  const id = num(raw.id);
  const name = str(raw.name);
  if (id === null || name === null) {
    return null;
  }

  return {
    id,
    name,
    sizeInBytes: num(raw.size_in_bytes) ?? 0,
    expired: raw.expired === true,
    createdAt: str(raw.created_at) ?? "",
    expiresAt: str(raw.expires_at),
    digest: str(raw.digest),
  };
}

export function parsed<T>(items: Json[], parse: (raw: Json) => T | null): T[] {
  return items.map(parse).filter((x): x is T => x !== null);
}

/** A workflow filter is part of the path; the rest are query items. */
export function runsPath(query: CiRunQuery): string {
  const items = new URLSearchParams({ per_page: String(query.limit) });
  if (query.branch) {
    items.set("branch", query.branch);
  }
  if (query.status) {
    items.set("status", query.status);
  }
  if (query.event) {
    items.set("event", query.event);
  }
  if (query.page > 1) {
    items.set("page", String(query.page));
  }
  const base = query.workflowId
    ? `actions/workflows/${query.workflowId}/runs`
    : "actions/runs";

  return `${base}?${items.toString()}`;
}
