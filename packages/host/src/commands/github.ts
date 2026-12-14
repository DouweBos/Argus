import {
  deletePullRequestBranch,
  editPullRequestBody,
  markPullRequestVisited,
  readyPullRequest,
  reopenPullRequest,
  resolvePullRequestConflicts,
  togglePullRequestReaction,
} from "../services/codeHost/prDetailActions";
import {
  closePullRequest,
  commentOnPullRequest,
  createPullRequest,
  getPullRequestDetail,
  getPullRequestDiff,
  listInterestingPullRequests,
  listIssues,
  mergePullRequest,
} from "../services/codeHost/pullRequests";
import { defineTypedCommand } from "../services/command/registry";
import {
  cancelCiRun,
  dispatchCiWorkflow,
  downloadCiArtifact,
  getCiJobLog,
  getCiRun,
  getCiDispatchForm,
  getCiWorkflowFile,
  listCiArtifacts,
  listCiJobAnnotations,
  listCiJobs,
  listCiRuns,
  listCiWorkflows,
  rerunCiRun,
} from "../services/github/actions";
import {
  readStagedCiArtifact,
  releaseCiArtifact,
  stageCiArtifact,
} from "../services/github/actionsStaging";
import { autofillPullRequestBody } from "../services/session/prAutofill";
import { readPullRequestTemplate } from "../services/session/pullRequest";

export function registerGithubCommands(): void {
  defineTypedCommand("list_interesting_pull_requests", (p) =>
    listInterestingPullRequests(p.repoRoots),
  );
  defineTypedCommand("get_pull_request_detail", (p) =>
    getPullRequestDetail(p.owner, p.repo, p.number),
  );
  defineTypedCommand("get_pull_request_diff", (p) =>
    getPullRequestDiff(p.owner, p.repo, p.number),
  );
  defineTypedCommand("read_pr_template", (p) =>
    readPullRequestTemplate(p.repoRoot),
  );
  defineTypedCommand("autofill_pr_template", (p) => autofillPullRequestBody(p));
  defineTypedCommand("gh_pr_create", (p) => createPullRequest(p));
  defineTypedCommand("gh_pr_comment", (p) => commentOnPullRequest(p));
  defineTypedCommand("gh_pr_merge", (p) => mergePullRequest(p));
  defineTypedCommand("gh_pr_close", (p) => closePullRequest(p));
  defineTypedCommand("gh_pr_reopen", (p) => reopenPullRequest(p));
  defineTypedCommand("gh_pr_ready", (p) => readyPullRequest(p));
  defineTypedCommand("gh_pr_edit_body", (p) => editPullRequestBody(p));
  defineTypedCommand("gh_pr_delete_branch", (p) => deletePullRequestBranch(p));
  defineTypedCommand("gh_pr_toggle_reaction", (p) =>
    togglePullRequestReaction(p),
  );
  defineTypedCommand("gh_pr_resolve_conflicts", (p) =>
    resolvePullRequestConflicts(p),
  );
  defineTypedCommand("mark_pull_request_visited", (p) => {
    markPullRequestVisited(p);
  });
  defineTypedCommand("gh_list_issues", (p) => listIssues(p.repoRoot));
  defineTypedCommand("ci_list_workflows", (p) => listCiWorkflows(p.repoRoot));
  defineTypedCommand("ci_list_runs", (p) => listCiRuns(p.repoRoot, p.query));
  defineTypedCommand("ci_get_run", (p) => getCiRun(p.repoRoot, p.runId));
  defineTypedCommand("ci_list_jobs", (p) => listCiJobs(p.repoRoot, p.runId));
  defineTypedCommand("ci_job_annotations", (p) =>
    listCiJobAnnotations(p.repoRoot, p.jobId),
  );
  defineTypedCommand("ci_job_log", (p) => getCiJobLog(p.repoRoot, p.jobId));
  defineTypedCommand("ci_list_artifacts", (p) =>
    listCiArtifacts(p.repoRoot, p.runId),
  );
  defineTypedCommand("ci_download_artifact", (p) =>
    downloadCiArtifact(p.repoRoot, p.artifactId, p.destination),
  );
  defineTypedCommand("ci_stage_artifact", (p) =>
    stageCiArtifact(p.repoRoot, p.artifactId),
  );
  defineTypedCommand("ci_read_staged_artifact", (p) =>
    readStagedCiArtifact(p.token, p.offset, p.length),
  );
  defineTypedCommand("ci_release_staged_artifact", (p) =>
    releaseCiArtifact(p.token),
  );
  defineTypedCommand("ci_rerun", (p) =>
    rerunCiRun(p.repoRoot, p.runId, p.failedOnly),
  );
  defineTypedCommand("ci_cancel", (p) => cancelCiRun(p.repoRoot, p.runId));
  defineTypedCommand("ci_workflow_file", (p) =>
    getCiWorkflowFile(p.repoRoot, p.path, p.ref),
  );
  defineTypedCommand("ci_dispatch_form", (p) =>
    getCiDispatchForm(p.repoRoot, p.path, p.ref),
  );
  defineTypedCommand("ci_dispatch", (p) =>
    dispatchCiWorkflow(p.repoRoot, p.workflowId, p.ref, p.inputs),
  );
}
