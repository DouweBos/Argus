/** Reopening, readying, editing, reacting on a merge request and deleting its merged branch, through `glab`. */

import type { ReactionContent } from "../codeHost/prTypes";
import type { RepoRef } from "../codeHost/remoteUrl";
import { glabGraphql, glabRest, gqlString, projectApiPath } from "./glab";
import { mrPath } from "./mrActions";
import { AWARD_NAMES } from "./mrExtras";

export async function reopenMergeRequest(
  ref: RepoRef,
  number: number,
): Promise<void> {
  await glabRest(ref.host, mrPath(ref, number), {
    method: "PUT",
    fields: { state_event: "reopen" },
  });
}

export async function readyMergeRequest(
  ref: RepoRef,
  number: number,
): Promise<void> {
  const data = await glabGraphql<{
    mergeRequestSetDraft?: { errors?: string[] } | null;
  }>(
    ref.host,
    `mutation { mergeRequestSetDraft(input: { projectPath: ${gqlString(ref.path)}, iid: ${gqlString(String(number))}, draft: false }) { errors } }`,
  );
  const errors = data.mergeRequestSetDraft?.errors ?? [];
  if (errors.length > 0) {
    throw errors.join("; ");
  }
}

export async function editMergeRequestDescription(
  ref: RepoRef,
  number: number,
  body: string,
): Promise<void> {
  await glabRest(ref.host, mrPath(ref, number), {
    method: "PUT",
    fields: { description: body },
  });
}

export async function deleteMergeRequestBranch(
  ref: RepoRef,
  number: number,
): Promise<void> {
  const mr = await glabRest<{
    source_branch: string;
    source_project_id: number;
  }>(ref.host, mrPath(ref, number));
  const project =
    mr.source_project_id > 0
      ? `projects/${mr.source_project_id}`
      : projectApiPath(ref.path);
  await glabRest(
    ref.host,
    `${project}/repository/branches/${encodeURIComponent(mr.source_branch)}`,
    { method: "DELETE" },
  );
}

export async function toggleMergeRequestAward(
  ref: RepoRef,
  subjectId: string,
  content: ReactionContent,
  reacted: boolean,
): Promise<void> {
  const mutation = reacted ? "awardEmojiRemove" : "awardEmojiAdd";
  const data = await glabGraphql<
    Record<string, { errors?: string[] } | null | undefined>
  >(
    ref.host,
    `mutation { ${mutation}(input: { awardableId: ${gqlString(subjectId)}, name: ${gqlString(AWARD_NAMES[content])} }) { errors } }`,
  );
  const errors = data[mutation]?.errors ?? [];
  if (errors.length > 0) {
    throw errors.join("; ");
  }
}
