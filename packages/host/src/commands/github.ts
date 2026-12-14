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
}
