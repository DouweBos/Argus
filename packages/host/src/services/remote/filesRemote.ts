/**
 * The phone's read-only window on a session's files: one file at a time, and
 * worktree search. Confined to the session's own worktree — unlike the admin
 * `code_read_file`, never another project — plus the scratchpads of the
 * session's own agents, where the files their messages link to live.
 */

import type {
  CodeFile,
  CodeFileRange,
  MethodParams,
} from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { appState } from "../../state";
import { agentTmpRoot } from "../agent/agentTmp";
import { loadHistoryIndex } from "../agent/chatHistory";
import {
  MAX_PHONE_BYTES,
  readCodeFile,
  readCodeFileRange,
} from "../code/files";
import { clientPath } from "../code/paths";
import {
  cancelCodeSearch,
  codeSearchSession,
  startCodeSearch,
} from "../code/search";
import { readFileBytes } from "../file/bytes";
import { resolveContainedPath } from "../file/operations";

/** The agent whose temp folder holds `file`, when that agent ran in this session. */
async function ownAgentScratchFile(
  sessionId: string,
  requested: string,
): Promise<string | null> {
  let root: string;
  let file: string;
  try {
    root = await fs.promises.realpath(agentTmpRoot());
    file = await fs.promises.realpath(requested);
  } catch {
    return null;
  }
  if (!file.startsWith(root + path.sep)) {
    return null;
  }
  const agentId = path.relative(root, file).split(path.sep)[0];
  if (appState.agents.get(agentId)?.sessionId === sessionId) {
    return file;
  }
  const repoRoot = appState.sessions.get(sessionId)?.repo_root;
  const ran = repoRoot
    ? loadHistoryIndex(repoRoot).some(
        (e) => e.agentId === agentId && e.argusSessionId === sessionId,
      )
    : false;

  return ran ? file : null;
}

/** `requested` as a path inside the session's worktree or its agents' scratchpads, or a thrown reason. */
async function sessionRelative(
  sessionId: string,
  requested: string,
): Promise<string> {
  if (path.isAbsolute(requested)) {
    const scratch = await ownAgentScratchFile(sessionId, requested);
    if (scratch) {
      return scratch;
    }
    throw "Path must be relative to the session";
  }
  const absolute = await resolveContainedPath(sessionId, requested, {
    mustExist: true,
  });
  const rel = await clientPath(sessionId, absolute);
  if (rel === null || path.isAbsolute(rel)) {
    throw "Path is outside this session";
  }

  return rel;
}

export async function readSessionFile(
  sessionId: string,
  requested: string,
): Promise<CodeFile> {
  return readCodeFile(
    sessionId,
    await sessionRelative(sessionId, requested),
    MAX_PHONE_BYTES,
  );
}

/** A page of a file too large for `readSessionFile`. */
export async function readSessionFileRange(
  sessionId: string,
  requested: string,
  offset: number,
  length: number,
): Promise<CodeFileRange> {
  return readCodeFileRange(
    sessionId,
    await sessionRelative(sessionId, requested),
    offset,
    length,
  );
}

/** A PDF's or an image's bytes, base64, under the same confinement. */
export async function readSessionFileBytes(
  sessionId: string,
  requested: string,
): Promise<{ data: string; size: number }> {
  const data = await readFileBytes(
    sessionId,
    await sessionRelative(sessionId, requested),
  );

  return { data, size: Buffer.byteLength(data, "base64") };
}

export function searchSessionFiles(
  p: z.output<(typeof MethodParams)["files.search"]>,
): { search_id: string } {
  const { searchId } = startCodeSearch(
    p.session_id,
    {
      query: p.query,
      regex: p.regex,
      caseSensitive: p.case_sensitive,
      wholeWord: p.whole_word,
      include: p.include,
      exclude: p.exclude,
      maxResults: p.max_results,
    },
    p.search_id,
  );

  return { search_id: searchId };
}

/** Only a search of this session: a scoped guest can't stop someone else's. */
export function cancelSessionSearch(
  sessionId: string,
  searchId: string,
): { accepted: boolean } {
  if (codeSearchSession(searchId) !== sessionId) {
    return { accepted: false };
  }
  cancelCodeSearch(searchId);

  return { accepted: true };
}
