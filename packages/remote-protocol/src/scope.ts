/**
 * Scoped grants: narrowing a capability grant to specific agents and devices.
 *
 * A normal paired device has no scope and reaches everything its capability
 * tier allows. A huddle guest carries a {@link GrantScope} and may only address
 * what the scope names — enforced host-side in `dispatch()`, never by the
 * client hiding UI.
 *
 * The table below is the whole surface: `Record<RemoteMethod, …>` means a new
 * method fails to compile until its scope rule is decided, so a method can
 * never slip past the check by being forgotten.
 */

import type { RemoteMethod } from "./capabilities";
import { browserClaimId } from "./models";

/** What a scoped grant may address. Absent scope means "everything". */
export interface GrantScope {
  /** Live agent ids this grant may read and drive. */
  agent_ids: string[];
  /** Claim keys (simulator udid / android serial / `browser:<sessionId>`). */
  device_keys: string[];
}

/**
 * How a method relates to a scope.
 * - `agent` / `device` / `browser` / `session`: the named param must resolve to
 *   something inside the scope, else the call is denied.
 * - `filter`: an enumerating method — it runs and its result is narrowed, so a
 *   guest sees one agent rather than an error.
 * - `open`: addresses nothing scopable (this connection's own device record,
 *   host endpoints).
 * - `denied`: creates or destroys things a guest has no business touching.
 */
export type ScopeRule =
  | { kind: "agent"; param: string }
  | { kind: "browser"; param: string }
  | { kind: "denied" }
  | { kind: "device"; param: string }
  | { kind: "filter" }
  | { kind: "open" }
  | { kind: "session"; param: string };

const agent = (param = "agent_id"): ScopeRule => ({ kind: "agent", param });
const device = (param = "device_id"): ScopeRule => ({ kind: "device", param });
const browser = (param = "session_id"): ScopeRule => ({
  kind: "browser",
  param,
});
const session = (param = "session_id"): ScopeRule => ({
  kind: "session",
  param,
});
const FILTER: ScopeRule = { kind: "filter" };
const OPEN: ScopeRule = { kind: "open" };
const DENIED: ScopeRule = { kind: "denied" };

/**
 * Every remote method and the subject a scope check resolves it against.
 * Session-addressed methods resolve through the scoped agents' sessions: a
 * guest can read the diff of the work its agent is doing, and nothing else.
 */
export const METHOD_SCOPE: Record<RemoteMethod, ScopeRule> = {
  "host.endpoints": OPEN,
  "host.ping": OPEN,
  "account.status": OPEN,
  "account.request_link": DENIED,
  // A huddle guest isn't on the account; nothing it could hand over applies.
  "account.sync": DENIED,

  // The host owner's Claude sign-ins: the list names their email and org, and
  // switching one silently changes what every new agent spends. Nothing a
  // huddle guest has a claim on.
  "claude_accounts.list": DENIED,
  "runners.accounts": DENIED,
  // Installing third-party code on the owner's computer.
  "runners.registry": DENIED,
  "runners.registry_add": DENIED,
  "runners.registry_update": DENIED,
  "runners.registry_remove": DENIED,
  "runner_updates.get": DENIED,
  "runner_updates.update": DENIED,
  "runner_updates.dismiss": DENIED,
  "claude_accounts.set_active": DENIED,
  "claude_accounts.add": DENIED,
  "claude_accounts.remove": DENIED,
  "claude_accounts.rename": DENIED,
  // The host owner's plan usage, per account.
  "usage.limits": DENIED,
  "usage.summary": DENIED,
  "usage.prices": DENIED,
  "usage.set_prices": DENIED,
  "usage.model_filter": DENIED,
  "usage.set_model_filter": DENIED,
  "star_prompt.get": DENIED,
  "star_prompt.respond": DENIED,
  "claude_accounts.login_start": DENIED,
  "claude_accounts.login_cancel": DENIED,
  "claude_accounts.login_submit_code": DENIED,
  "claude_accounts.login_status": DENIED,

  "projects.list": FILTER,
  "sessions.list": FILTER,
  // Accepted and ignored: a guest's view never warms the owner's sessions.
  "sessions.viewing": OPEN,
  "sessions.start_options": session(),
  "scratch_pads.list": FILTER,
  "agents.list": FILTER,
  "agents.stopped": FILTER,
  "devices.list": FILTER,
  // The host owner's other machines; nothing a guest has a claim on.
  "device_hosts.list": DENIED,
  // Spends the owner's money; a guest never starts a billed session.
  "device_hosts.start_eas_session": DENIED,
  // Ending one only saves it, so a guest granted the device may.
  "device_hosts.stop_eas_session": device(),

  "agents.status": agent(),
  "agents.vitals": agent(),
  "agents.mcp_status": agent(),
  "agents.mcp_server": agent(),
  "agents.transcript": agent(),
  "agents.image": agent(),
  // A guest names its agent; the host serves only images that agent's chat shows.
  "agents.chat_image": agent(),
  // Only paths the guest's agent names in its own messages (checked host-side).
  "agents.local_image": agent(),
  "agents.capabilities": agent(),
  "agents.send": agent(),
  "agents.interrupt": agent(),
  "agents.dismiss_limit_resume": agent(),
  "agents.limit_handoff": agent(),
  "agents.handoff_to_account": agent(),
  "agents.stop": agent(),
  "agents.set_title": agent(),
  "agents.set_model": agent(),
  "agents.set_claude_account": agent(),
  "agents.set_permission_mode": agent(),
  "agents.set_effort": agent(),
  // Scoped to its agent; the handler still refuses any scoped guest — what the
  // host brings back on its next start is the owner's call.
  "agents.set_pinned": agent(),
  // Scoped to its agent; the handler refuses a scoped saved-chat export.
  "agents.export": agent(),
  "agents.queue_list": agent(),
  "agents.queue_add": agent(),
  "agents.queue_remove": agent(),
  "agents.queue_update": agent(),
  "agents.queue_send_now": agent(),
  // Scoped to its agent; the handler still refuses any scoped guest — the
  // unsent message is the owner's, a guest types in a composer of their own.
  "agents.draft_get": agent(),
  "agents.draft_set_text": agent(),
  "agents.draft_add_images": agent(),
  "agents.draft_remove_image": agent(),
  "agents.draft_set_image_edits": agent(),
  "agents.draft_set_elements": agent(),
  "agents.draft_clear": agent(),
  "agents.rewind": agent(),
  "agents.ask_side": agent(),
  "permission.respond": agent(),
  // Scoped to its agent; the handler still refuses any scoped guest — a
  // secret is the owner's to give.
  "secret.respond": agent(),

  // Keyed by a history id, not an agent id — nothing a scope can name, and a
  // guest has no business reading agents that ran before the huddle.
  "agents.stopped_transcript": DENIED,
  "agents.stopped_image": DENIED,
  "agents.history_search": DENIED,
  "agents.history_delete": DENIED,
  // Spawning is creating an agent outside the scope by definition.
  "agents.spawn": DENIED,
  // Scoped to its source agent; the handler still refuses any scoped guest,
  // since the fork it starts is outside the scope.
  "agents.fork": agent(),
  // Likewise: the new agent it starts is outside the scope.
  "agents.continue_on_runner": agent(),
  // Spends on another runner's account: the handler refuses any scoped connection.
  "agents.switch_runner": agent(),
  // Likewise: the chat leaves the scope for another session.
  "agents.transfer": agent(),
  // The same agent, restarted in place.
  "agents.resume": agent(),

  // This connection's own device record and push registration.
  "device.rename": OPEN,
  "device.capabilities": OPEN,
  "device.push_info": OPEN,
  "device.register_push": OPEN,
  "device.unregister_push": OPEN,
  "device.set_notifications": OPEN,
  // Every agent on the host, so a guest gets none of it.
  "live_activity.snapshot": DENIED,
  "live_activity.register": DENIED,
  "live_activity.unregister": OPEN,

  "sessions.files": session(),
  "sessions.resolve_mention_path": session(),
  "sessions.upload_attachment": session(),
  "files.read": session(),
  "files.read_bytes": session(),
  "mcp.app_for_tool": session(),
  "files.read_range": session(),
  "files.search": session(),
  "files.search_cancel": session(),
  "sessions.git_status": session(),
  // Terminal output carries whatever the host's shells print — env dumps,
  // tokens in URLs — which is the owner's, not a huddle guest's.
  "terminals.list": DENIED,
  "terminals.read": DENIED,
  "terminals.scrollback": DENIED,
  "sessions.branches": session(),
  // Only useful for creating a session, which a guest can't.
  "projects.base_branches": DENIED,
  "projects.remove": DENIED,
  "projects.create_folder": DENIED,
  "projects.rename_folder": DENIED,
  "projects.delete_folder": DENIED,
  "projects.move_to_folder": DENIED,
  "projects.reorder": DENIED,
  "projects.reorder_folder": DENIED,
  "projects.set_folder_appearance": DENIED,
  "projects.set_color": DENIED,
  "projects.set_muted": DENIED,
  "sessions.diff": session(),
  "sessions.viewed_files": session(),
  "sessions.set_file_viewed": session(),
  "sessions.turns": session(),
  "sessions.timeline": session(),
  "sessions.line_attribution": session(),
  // Rewriting the files under an agent is the engineer's call, like committing.
  "sessions.restore_turn": DENIED,
  "sessions.undo_restore": DENIED,
  "sessions.diff_range": session(),
  "sessions.stack": session(),
  "sessions.merge_blockers": session(),
  "sessions.merge_conflicts": session(),
  // Starting an agent is the engineer's call, never a guest's.
  "sessions.fix_conflicts": DENIED,

  // Creating, destroying or re-pointing a session/branch is the engineer's
  // call, never a guest's — even for the session their agent runs in.
  "sessions.create": DENIED,
  "sessions.create_compare": DENIED,
  "sessions.keep_compare": DENIED,
  // A compare run spans sessions a guest's agent isn't in.
  "sessions.compare": DENIED,
  "sessions.compare_screenshot": session(),
  "scratch_pads.create": DENIED,
  "triage.start": DENIED,
  "sessions.delete": DENIED,
  "sessions.rename": DENIED,
  "sessions.set_muted": DENIED,
  "sessions.rename_branch": DENIED,
  "sessions.make_cross_project": DENIED,
  "sessions.set_base_branch": DENIED,
  "sessions.retry_setup": DENIED,
  "sessions.mark_ready": DENIED,
  // Wakes agents and spends turns on GitHub chatter: the engineer's call.
  "sessions.watch_pull_request": DENIED,
  // Sorting the engineer's own list.
  "sessions.settle": DENIED,
  "sessions.set_status": DENIED,
  "sessions.set_unread": DENIED,
  "sessions.archive": DENIED,
  "sessions.pause": DENIED,
  "sessions.resume": DENIED,
  "sessions.snooze": DENIED,
  "sessions.checkout": DENIED,
  // Landing work is the engineer's call too — a guest reviews, never ships.
  "sessions.commit": DENIED,
  "sessions.draft_commit_message": DENIED,
  "sessions.commit_identity": DENIED,
  "sessions.push": DENIED,
  "sessions.merge_base": DENIED,
  "sessions.restack": DENIED,
  "sessions.land_stack": DENIED,
  "sessions.stashes": DENIED,
  "sessions.stash_apply": DENIED,
  "sessions.stash_drop": DENIED,
  "sessions.tags": DENIED,
  "sessions.create_branch": DENIED,
  "sessions.delete_branch": DENIED,
  // Branch history and branch ops are project-root only — a guest's grant is
  // one agent's session, never the repo behind it.
  "sessions.branch_log": DENIED,
  "sessions.commit_diff": DENIED,
  "sessions.compare_branches": DENIED,
  "sessions.branch_pr_url": DENIED,
  "sessions.merge_branch": DENIED,
  "sessions.rebase_current": DENIED,
  "sessions.push_branch": DENIED,
  "sessions.pull": DENIED,
  "sessions.rename_local_branch": DENIED,
  "sessions.pin_branch": DENIED,

  "devices.watch": device(),
  "devices.unwatch": device(),
  "devices.claim": device(),
  "devices.release": device(),
  "devices.claim_status": device(),
  "devices.state": device(),
  "devices.set_orientation": device(),
  "devices.set_fold": device(),
  "devices.restart": device(),
  // Pairing a phone is the host's business, not one agent's.
  "devices.android_discover": DENIED,
  "devices.android_pair": DENIED,
  "devices.android_connect": DENIED,
  "devices.android_disconnect": DENIED,
  "devices.tool_state": device(),
  "devices.tool": device(),
  "devices.screenshot": device(),
  "devices.boot": device(),
  "devices.shutdown": device(),
  "devices.touch": device(),
  "devices.button": device(),
  "devices.keyboard": device(),
  "devices.text": device(),

  // Automations are the host's own surface, not an agent's. A huddle guest is
  // handed one agent and nothing else — least of all the clock behind it.
  "automations.list": DENIED,
  "automations.upcoming": DENIED,
  "automations.runs": DENIED,
  "automations.run": DENIED,
  "automations.scratch_runs": DENIED,
  "automations.get": DENIED,
  "automations.sources": DENIED,
  "automations.runners": DENIED,
  "automations.create": DENIED,
  "automations.update": DENIED,
  "automations.revise_playbook": DENIED,
  "automations.delete": DENIED,
  "automations.memories": DENIED,
  "automations.save_memory": DENIED,
  // Teammates are the host owner's, like automations.
  "teammates.list": DENIED,
  "teammates.get": DENIED,
  "teammates.templates": DENIED,
  "teammates.memories": DENIED,
  "teammates.create": DENIED,
  "teammates.update": DENIED,
  "teammates.delete": DENIED,
  "teammates.save_soul": DENIED,
  "teammates.revise_soul": DENIED,
  "teammates.create_from_template": DENIED,
  "teammates.promote": DENIED,
  "teammates.add_duty": DENIED,
  "teammates.remove_duty": DENIED,
  "teammates.save_memory": DENIED,
  "teammates.delete_memory": DENIED,
  "teammates.threads": DENIED,
  "teammates.open_thread": DENIED,
  "teammates.archive_thread": DENIED,
  "teammates.resume_thread": DENIED,
  "teammates.edit_slack_post": DENIED,
  "teammates.delete_slack_post": DENIED,
  "assistant.open": DENIED,
  "assistant.reset": DENIED,
  "assistant.undo": DENIED,
  "assistant.catch_up": DENIED,
  "assistant.changes": DENIED,
  "automations.delete_memory": DENIED,
  "automations.set_enabled": DENIED,
  "automations.follow_add": DENIED,
  "automations.follow_extend": DENIED,
  "automations.follow_catch_up": DENIED,
  "automations.follow_remove": DENIED,
  "automations.rotate_webhook": DENIED,
  "automations.run_now": DENIED,
  "automations.run_scratch": DENIED,
  "automations.save_scratch_run": DENIED,
  "automations.cancel_run": DENIED,
  "automations.delete_run": DENIED,
  "automations.calibration": DENIED,
  "automations.draft": DENIED,
  "automations.default_autonomy": DENIED,
  "automations.set_default_autonomy": DENIED,
  "worktrees.cleanup_preview": DENIED,
  "worktrees.cleanup_run": DENIED,
  "worktrees.set_cleanup_policy": DENIED,
  "disk.usage": DENIED,
  "disk.reclaim": DENIED,
  "disk.set_policy": DENIED,
  "automations.mark_run_read": DENIED,
  "automations.run_feedback": DENIED,
  // Blueprints create repos on the host owner's GitHub account.
  "blueprints.list": DENIED,
  "blueprints.runs": DENIED,
  "blueprints.create": DENIED,
  "blueprints.update": DENIED,
  "blueprints.delete": DENIED,
  "blueprints.create_project": DENIED,
  "blueprints.draft": DENIED,
  "blueprints.revise": DENIED,
  "widgets.list": DENIED,
  "widgets.templates": DENIED,
  "widgets.refresh": DENIED,
  "widgets.delete": DENIED,
  "widgets.compose": DENIED,
  "projects.clone_defaults": DENIED,
  "projects.clone_preview": DENIED,
  "projects.clones": DENIED,
  "projects.clone": DENIED,
  "projects.clone_cancel": DENIED,
  // The host owner's own skills, which every agent on the computer loads.
  "skills.list": DENIED,
  "skills.install": DENIED,
  "skills.update": DENIED,
  "skills.remove": DENIED,
  "skills.share": DENIED,
  // The host owner's Linear account; a guest has no claim on it.
  "integrations.list": DENIED,
  "integrations.connect_key": DENIED,
  "integrations.disconnect": DENIED,
  "slack.status": DENIED,
  "slack.manifest": DENIED,
  "slack.connect": DENIED,
  "slack.disconnect": DENIED,
  "slack.set_untagged_route": DENIED,
  "linear.issues": DENIED,
  "linear.issue": DENIED,
  "linear.update_issue": DENIED,
  "linear.comment": DENIED,
  "figma.frame_details": DENIED,
  "design.compare": DENIED,
  // A guest reviews the agent it was handed; it does not speak on GitHub.
  "github.issues": DENIED,
  "github.pull_requests": DENIED,
  "github.pull_request": DENIED,
  "github.create_pull_request": DENIED,
  "github.pull_request_template": DENIED,
  "github.fill_pull_request": DENIED,
  "github.merge_pull_request": DENIED,
  "github.comment_pull_request": DENIED,
  "github.pull_request_diff": DENIED,
  "github.pull_request_viewed_files": DENIED,
  "github.set_pull_request_file_viewed": DENIED,
  "github.review_pull_request": DENIED,
  // A guest's grant is one agent's session, not the repo's CI.
  "actions.workflows": DENIED,
  "actions.runs": DENIED,
  "actions.run": DENIED,
  "actions.run_card": DENIED,
  "actions.checks_card": DENIED,
  "actions.jobs": DENIED,
  "actions.annotations": DENIED,
  "actions.job_log": DENIED,
  "actions.artifacts": DENIED,
  "actions.artifact_download": DENIED,
  "actions.dispatch_form": DENIED,
  "actions.rerun": DENIED,
  "actions.cancel": DENIED,
  "actions.workflow_file": DENIED,
  "actions.dispatch": DENIED,
  "github.close_pull_request": DENIED,
  "github.reopen_pull_request": DENIED,
  "github.ready_pull_request": DENIED,
  "github.edit_pull_request_body": DENIED,
  "github.delete_pull_request_branch": DENIED,
  "github.toggle_pull_request_reaction": DENIED,
  "github.resolve_pull_request_conflicts": DENIED,
  "github.mark_pull_request_visited": DENIED,
  "review_guides.get": DENIED,
  "review_guides.generate": DENIED,
  "review_guides.ask": DENIED,
  "proposals.list": DENIED,
  "proposals.accept": DENIED,
  "proposals.dismiss": DENIED,
  "proposals.resolve": DENIED,
  "proposals.perform_cleanup": DENIED,
  "proposals.cleanup_preview": DENIED,
  "proposals.get": DENIED,
  "proposals.request_revision": DENIED,

  // Browser streams share the claim table under a `browser:` prefix, so the
  // session id has to be namespaced before it is matched against device_keys.
  "browser.watch": browser(),
  "browser.unwatch": browser(),
};

/** Methods whose result is narrowed to the scope instead of being refused. */
export const SCOPE_FILTERED_METHODS = (
  Object.keys(METHOD_SCOPE) as RemoteMethod[]
).filter((m) => METHOD_SCOPE[m].kind === "filter");

export function isAgentInScope(scope: GrantScope, agentId: string): boolean {
  return scope.agent_ids.includes(agentId);
}

export function isDeviceInScope(scope: GrantScope, deviceKey: string): boolean {
  return scope.device_keys.includes(deviceKey);
}

export function isBrowserInScope(
  scope: GrantScope,
  sessionId: string,
): boolean {
  return isDeviceInScope(scope, browserClaimId(sessionId));
}
