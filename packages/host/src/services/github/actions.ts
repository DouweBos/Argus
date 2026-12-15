/**
 * GitHub Actions for a project, over `gh api`: workflows, runs, jobs, logs,
 * artifacts, and rerun / cancel / dispatch. Mirrors the REST endpoints under
 * `repos/{owner}/{repo}/actions/…`.
 */

import { spawnCli } from "@argus/host-kit";
import type {
  CiAnnotation,
  CiArtifact,
  CiArtifactFile,
  CiDispatchForm,
  CiJob,
  CiJobLog,
  CiRun,
  CiRunPage,
  CiRunQuery,
  CiWorkflow,
} from "@argus/remote-protocol";
import fs from "node:fs";
import { remoteRepoRefs } from "../codeHost/repos";
import { capture } from "../telemetry/telemetry";
import {
  cachedGet,
  FRESH_MS,
  invalidateRepo,
  type ConditionalAnswer,
} from "./actionsCache";
import {
  arr,
  num,
  parseAnnotation,
  parseArtifact,
  parseJob,
  parseRun,
  parseWorkflow,
  parsed,
  runsPath,
  type Json,
} from "./actionsParse";
import { parseDispatchForm } from "./workflowDispatch";

/** What a phone or the panel gets of a job log: its tail, where failures are. */
export const MAX_LOG_BYTES = 512 * 1024;
const MAX_JSON_BYTES = 32 * 1024 * 1024;

export interface CiRepo {
  host: string;
  /** `owner/repo`. */
  path: string;
}

/** The GitHub repo whose Actions a project means: `origin`, else its first GitHub remote. */
export async function ciRepo(repoRoot: string): Promise<CiRepo> {
  const refs = (await remoteRepoRefs(repoRoot)).filter(
    (r) => r.ref.kind === "github",
  );
  const hit = refs.find((r) => r.remote === "origin") ?? refs[0];
  if (!hit) {
    throw "This project has no GitHub remote, so it has no GitHub Actions.";
  }

  return { host: hit.ref.host, path: hit.ref.path };
}

function ghError(e: unknown, stderr: string): string {
  const code = (e as { code?: string } | null)?.code;
  if (code === "ENOENT") {
    return "gh CLI is not installed. Install it from https://cli.github.com and run `gh auth login`.";
  }
  const text = stderr.trim() || String(e);
  if (/not logged into|gh auth login|HTTP 401/i.test(text)) {
    return "Not authenticated with GitHub. Run `gh auth login` to sign in.";
  }

  return text.replace(/^gh: /, "");
}

interface GhCall {
  method?: "GET" | "POST";
  /** JSON body, sent on stdin. */
  body?: unknown;
  /** Stream stdout here instead of collecting it. */
  toFile?: string;
  /** Keep only the last this-many bytes of stdout. */
  tailBytes?: number;
  /** Ask with `-i` and this `If-None-Match`; a 304 then resolves. */
  conditional?: { etag: string | null };
}

interface GhOutput {
  stdout: Buffer;
  truncated: boolean;
}

function gh(
  repo: CiRepo,
  apiPath: string,
  call: GhCall = {},
): Promise<GhOutput> {
  const args = [
    "api",
    "--hostname",
    repo.host,
    "--method",
    call.method ?? "GET",
  ];
  if (call.body !== undefined) {
    args.push("--input", "-");
  }
  if (call.conditional) {
    args.push("-i");
    if (call.conditional.etag) {
      args.push("-H", `If-None-Match: ${call.conditional.etag}`);
    }
  }
  args.push(`repos/${repo.path}/${apiPath}`);

  return new Promise((resolve, reject) => {
    const child = spawnCli("gh", args, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    let truncated = false;
    let stderr = "";
    const file = call.toFile ? fs.createWriteStream(call.toFile) : null;

    child.stdout.on("data", (chunk: Buffer) => {
      if (file) {
        file.write(chunk);

        return;
      }
      chunks.push(chunk);
      size += chunk.length;
      if (call.tailBytes === undefined) {
        if (size > MAX_JSON_BYTES) {
          child.kill();
          reject("GitHub's answer was too large to read.");
        }

        return;
      }
      while (size - chunks[0]!.length >= call.tailBytes) {
        size -= chunks.shift()!.length;
        truncated = true;
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (e) => {
      file?.destroy();
      reject(ghError(e, stderr));
    });
    child.on("close", (code) => {
      const done = () => {
        // `gh` exits 1 on a 304, with the status line still on stdout.
        const notModified =
          call.conditional !== undefined &&
          /^HTTP\/[\d.]+ 304/.test(
            Buffer.concat(chunks).toString("utf8", 0, 32),
          );
        if (code !== 0 && !notModified) {
          if (call.toFile) {
            fs.rmSync(call.toFile, { force: true });
          }
          reject(ghError(new Error(`gh exited ${code}`), stderr));

          return;
        }
        let stdout = Buffer.concat(chunks);
        if (call.tailBytes !== undefined && stdout.length > call.tailBytes) {
          stdout = stdout.subarray(stdout.length - call.tailBytes);
          truncated = true;
        }
        resolve({ stdout, truncated });
      };
      if (file) {
        file.end(done);
      } else {
        done();
      }
    });
    if (call.body !== undefined) {
      child.stdin.end(JSON.stringify(call.body));
    } else {
      child.stdin.end();
    }
  });
}

/** Status, headers and body of a `gh api -i` answer. */
export function parseIncluded(raw: string): ConditionalAnswer {
  const split = raw.search(/\r?\n\r?\n/);
  const head = split === -1 ? raw : raw.slice(0, split);
  const body = split === -1 ? "" : raw.slice(split).trim();
  const status = /^HTTP\/[\d.]+ 304/.test(head) ? 304 : 200;
  const header = (name: string): string | null =>
    new RegExp(`^${name}:\\s*(.+?)\\s*$`, "im").exec(head)?.[1] ?? null;
  let json: unknown = null;
  if (status === 200) {
    try {
      json = JSON.parse(body);
    } catch {
      throw "GitHub's answer could not be read.";
    }
  }
  const left = header("x-ratelimit-remaining");

  return {
    status,
    etag: header("etag"),
    body: json,
    remaining: left === null ? null : Number(left),
  };
}

/** Workflows, files and annotations rarely change; a minute is fresh enough. */
const SLOW_MS = 60_000;

const repoKey = (repo: CiRepo) => `${repo.host}/${repo.path}/`;

/** A cached, coalesced GET; see `actionsCache.ts`. */
export async function getJson(
  repo: CiRepo,
  apiPath: string,
  ttl: number = FRESH_MS,
): Promise<Json> {
  const body = await cachedGet(
    repoKey(repo) + apiPath,
    async (etag) => {
      const { stdout } = await gh(repo, apiPath, { conditional: { etag } });

      return parseIncluded(stdout.toString("utf8"));
    },
    ttl,
  );

  return body as Json;
}

type CiAction =
  | "cancel"
  | "dispatch"
  | "download_artifact"
  | "rerun_failed"
  | "rerun";

async function acted(
  action: CiAction,
  work: () => Promise<unknown>,
): Promise<void> {
  try {
    await work();
    capture("ci_run_acted", { action, success: true });
  } catch (e) {
    capture("ci_run_acted", { action, success: false });
    throw e;
  }
}

// ── Commands ─────────────────────────────────────────────────────────────

export async function listCiWorkflows(repoRoot: string): Promise<CiWorkflow[]> {
  const repo = await ciRepo(repoRoot);
  const json = await getJson(repo, "actions/workflows?per_page=100", SLOW_MS);

  return parsed(arr(json.workflows), parseWorkflow);
}

export async function listCiRuns(
  repoRoot: string,
  query: CiRunQuery,
): Promise<CiRunPage> {
  const repo = await ciRepo(repoRoot);
  const json = await getJson(repo, runsPath(query));

  return {
    runs: parsed(arr(json.workflow_runs), parseRun),
    totalCount: num(json.total_count) ?? 0,
  };
}

export async function getCiRun(
  repoRoot: string,
  runId: number,
): Promise<CiRun> {
  const repo = await ciRepo(repoRoot);
  const run = parseRun(await getJson(repo, `actions/runs/${runId}`));
  if (!run) {
    throw `GitHub returned no run ${runId}.`;
  }

  return run;
}

export async function listCiJobs(
  repoRoot: string,
  runId: number,
): Promise<CiJob[]> {
  const repo = await ciRepo(repoRoot);
  const json = await getJson(
    repo,
    `actions/runs/${runId}/jobs?filter=latest&per_page=100`,
  );

  return parsed(arr(json.jobs), parseJob);
}

/** An Actions job is a check run under the same id. */
export async function listCiJobAnnotations(
  repoRoot: string,
  jobId: number,
): Promise<CiAnnotation[]> {
  const repo = await ciRepo(repoRoot);
  // A finished job's annotations don't change.
  const rows: unknown = await getJson(
    repo,
    `check-runs/${jobId}/annotations?per_page=100`,
    SLOW_MS,
  );

  return parsed(arr(rows), parseAnnotation);
}

export async function getCiJobLog(
  repoRoot: string,
  jobId: number,
): Promise<CiJobLog> {
  const repo = await ciRepo(repoRoot);
  // Only a finished job has a log, and it no longer changes.
  const log = await cachedGet(
    `${repoKey(repo)}actions/jobs/${jobId}/logs`,
    async () => {
      const { stdout, truncated } = await gh(
        repo,
        `actions/jobs/${jobId}/logs`,
        { tailBytes: MAX_LOG_BYTES },
      );
      let text = stdout.toString("utf8");
      if (truncated) {
        // Drop the partial first line (and any split UTF-8 sequence with it).
        text = text.slice(text.indexOf("\n") + 1);
      }

      return {
        status: 200,
        etag: null,
        body: { text, truncated },
        remaining: null,
      };
    },
    SLOW_MS,
  );

  return log as CiJobLog;
}

export async function listCiArtifacts(
  repoRoot: string,
  runId: number,
): Promise<CiArtifact[]> {
  const repo = await ciRepo(repoRoot);
  const json = await getJson(
    repo,
    `actions/runs/${runId}/artifacts?per_page=100`,
  );

  return parsed(arr(json.artifacts), parseArtifact);
}

export async function downloadCiArtifact(
  repoRoot: string,
  artifactId: number,
  destination: string,
): Promise<void> {
  await acted("download_artifact", async () => {
    const repo = await ciRepo(repoRoot);
    await gh(repo, `actions/artifacts/${artifactId}/zip`, {
      toFile: destination,
    });
  });
}

export async function rerunCiRun(
  repoRoot: string,
  runId: number,
  failedOnly: boolean,
): Promise<void> {
  await acted(failedOnly ? "rerun_failed" : "rerun", async () => {
    const repo = await ciRepo(repoRoot);
    await gh(
      repo,
      `actions/runs/${runId}/${failedOnly ? "rerun-failed-jobs" : "rerun"}`,
      { method: "POST" },
    );
    invalidateRepo(repoKey(repo));
  });
}

export async function cancelCiRun(
  repoRoot: string,
  runId: number,
): Promise<void> {
  await acted("cancel", async () => {
    const repo = await ciRepo(repoRoot);
    await gh(repo, `actions/runs/${runId}/cancel`, { method: "POST" });
    invalidateRepo(repoKey(repo));
  });
}

export async function getCiWorkflowFile(
  repoRoot: string,
  filePath: string,
  ref: string,
): Promise<string> {
  const repo = await ciRepo(repoRoot);
  const encoded = filePath
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
  const json = await getJson(
    repo,
    `contents/${encoded}?ref=${encodeURIComponent(ref)}`,
    SLOW_MS,
  );
  if (typeof json.content !== "string") {
    throw `${filePath} is not a file on ${ref}.`;
  }

  return Buffer.from(json.content, "base64").toString("utf8");
}

export async function dispatchCiWorkflow(
  repoRoot: string,
  workflowId: number,
  ref: string,
  inputs: Record<string, string>,
): Promise<void> {
  await acted("dispatch", async () => {
    const repo = await ciRepo(repoRoot);
    await gh(repo, `actions/workflows/${workflowId}/dispatches`, {
      method: "POST",
      body: { ref, inputs },
    });
    invalidateRepo(repoKey(repo));
  });
}

/** What a phone can take over the gateway in one message. */
export const MAX_PHONE_ARTIFACT_BYTES = 8 * 1024 * 1024;

/** The artifact's zip in memory, for a client without the host's disk. */
export async function readCiArtifact(
  repoRoot: string,
  artifactId: number,
): Promise<CiArtifactFile> {
  let file: CiArtifactFile | null = null;
  await acted("download_artifact", async () => {
    const repo = await ciRepo(repoRoot);
    const meta = parseArtifact(
      await getJson(repo, `actions/artifacts/${artifactId}`),
    );
    if (!meta) {
      throw `GitHub returned no artifact ${artifactId}.`;
    }
    if (meta.expired) {
      throw `${meta.name} has expired.`;
    }
    if (meta.sizeInBytes > MAX_PHONE_ARTIFACT_BYTES) {
      const mb = Math.ceil(meta.sizeInBytes / (1024 * 1024));
      throw `${meta.name} is ${mb} MB, over the 8 MB a phone can download. Open it on GitHub instead.`;
    }
    const { stdout } = await gh(repo, `actions/artifacts/${artifactId}/zip`);
    file = {
      name: `${meta.name}.zip`,
      data: stdout.toString("base64"),
      size: stdout.length,
    };
  });

  return file!;
}

export async function getCiDispatchForm(
  repoRoot: string,
  workflowPath: string,
  ref: string,
): Promise<CiDispatchForm> {
  return parseDispatchForm(
    await getCiWorkflowFile(repoRoot, workflowPath, ref),
  );
}
