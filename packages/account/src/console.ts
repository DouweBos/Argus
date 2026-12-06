/**
 * Account words for the terminal the host runs in (§5.9): `login` links this
 * computer with a code, `approve` approves another computer's link or a new
 * device's join from this console, `account` shows where things stand, `logout` unlinks.
 */

import { addHostEventSink } from "@argus/host-kit";
import type {
  AccountApprovalState,
  AccountConfigPatch,
  AccountLinkState,
  AccountResetNotice,
  AccountStatus,
} from "@argus/remote-protocol";
import { getManagedTunnelState } from "@argus/tunnel";
import { approveJoin, confirmJoin, listRequests } from "./approvals";
import { cancelLink, confirmLink, startLink } from "./link";
import { renameMember, revokeMember } from "./members";
import { setComputerName } from "./name";
import { dismissReset } from "./reset";
import {
  getAccountStatus,
  listHosts,
  listMembers,
  logout,
  setAccountConfig,
  switchManagedTunnel,
} from "./service";
import { getApprovalState, getLinkState } from "./status";

const YES_NO: Record<string, boolean> = {
  y: true,
  yes: true,
  n: false,
  no: false,
};

function noun(role: "device" | "host"): string {
  return role === "host" ? "computer" : "device";
}

function spaced(sas: string): string {
  return `${sas.slice(0, 3)} ${sas.slice(3)}`;
}

/** A boxed block so a question can't scroll past unnoticed between log lines. */
function boxed(lines: string[]): string {
  const rule = "─".repeat(56);

  return [rule, ...lines.map((l) => `  ${l}`), rule].join("\n");
}

/** How often an unanswered "Does it match?" is asked again. */
let reminderMs = 20_000;

/** Test-only: remind quickly. */
export function setConsoleReminderMs(ms: number): void {
  reminderMs = ms;
}

function linkReminder(state: AccountLinkState): string | null {
  if (state.kind === "awaiting_sas") {
    return `Still waiting for you: does ${spaced(state.sas)} match the code on ${state.approver_app_label} on "${state.approver_name}"? Type y or n, then Enter.`;
  }
  if (state.kind === "awaiting_first") {
    return "Still waiting for you: make this computer the first on your account? Type y or n, then Enter.";
  }

  return null;
}

function describeLink(state: AccountLinkState): string | null {
  switch (state.kind) {
    case "awaiting_claim":
      return [
        `Open ${state.verification_uri} and enter  ${state.user_code}   (expires in 10 min)`,
        "or type the code into the Argus app on your phone or Mac.",
        "Waiting…",
      ].join("\n  ");
    case "awaiting_first":
      return "Your account has no computers yet. Make this computer the first? [y/N]";
    case "awaiting_sas":
      return boxed([
        `${state.approver_app_label} on "${state.approver_name}" is approving this computer.`,
        `Code there:  ${spaced(state.sas)}`,
        "",
        "Does it match? Type y or n, then Enter.  [y/N]",
        "This computer isn't linked until you answer here.",
      ]);
    case "awaiting_approval":
      return "Confirmed here. Waiting for the other side to finish.";
    case "linked":
      return state.resumed
        ? "Already linked to your account: it was approved before this computer restarted. It now shows up on your devices."
        : "Linked. This computer now shows up on your devices.";
    case "error":
      return `Linking failed: ${state.message}`;
    case "idle":
      return null;
  }
}

function describeApproval(state: AccountApprovalState): string | null {
  switch (state.kind) {
    case "awaiting_sas":
      return boxed([
        `${state.subject_app_label} on "${state.subject_name}" wants to join your account.`,
        `Code on that ${noun(state.subject_role)}:  ${spaced(state.sas)}`,
        "",
        "Does it match? Type y or n, then Enter.  [y/N]",
      ]);
    case "awaiting_subject":
      return `Approved here. Waiting for ${state.subject_app_label} on "${state.subject_name}" to confirm the code on that ${noun(state.subject_role)}.`;
    case "approved":
      return `Approved. That ${noun(state.subject_role)} is now on your account.`;
    case "error":
      return `Approval failed: ${state.message}`;
    case "idle":
      return null;
  }
}

/** The account was reset elsewhere (§5.8): this computer must be linked again. */
export function describeReset(notice: AccountResetNotice): string {
  const by = notice.by_name ? ` from "${notice.by_name}"` : "";
  const on = new Date(notice.at).toLocaleString();

  return `This account was reset${by} on ${on}. Type "login" to link this computer again (or "account dismiss").`;
}

interface NumberedMember {
  id: string;
  title: string;
  line: string;
}

/** Computers then devices, in the order `account` prints and numbers them. */
async function numberedMembers(): Promise<NumberedMember[]> {
  const out: NumberedMember[] = [];
  for (const host of await listHosts()) {
    const title = `${host.app_label ?? "Argus"} on ${host.name}`;
    let where = host.online ? "online" : "offline";
    if (host.unfinished) {
      where = "didn't finish linking — remove it or link it again";
    }
    out.push({
      id: host.host_id,
      title,
      line: `${title}${host.is_self ? " (this computer)" : ""} — ${where}`,
    });
  }
  for (const device of listMembers().filter((m) => m.role === "device")) {
    const title = `${device.app_label ?? "Argus"} on ${device.name}`;
    out.push({
      id: device.id,
      title,
      line: `${title} — ${device.kind} device`,
    });
  }

  return out;
}

let pendingRemoval: NumberedMember | null = null;

async function confirmRemoval(
  yes: boolean,
  print: (line: string) => void,
): Promise<void> {
  const target = pendingRemoval;
  pendingRemoval = null;
  if (!target || !yes) {
    print("Nothing was removed.");

    return;
  }
  await revokeMember(target.id);
  print(`Removed ${target.title} from your account.`);
}

/** `account remove <n>` / `account rename <n> <name>`, by the numbers `account` prints. */
async function changeMember(
  action: "remove" | "rename",
  args: string[],
  print: (line: string) => void,
): Promise<void> {
  const members = await numberedMembers();
  const target = members[Number(args[0]) - 1];
  const name = args.slice(1).join(" ").trim();
  if (!target || (action === "rename" && !name)) {
    print(
      action === "remove"
        ? 'Type "account remove <number>", using a number from "account".'
        : 'Type "account rename <number> <name>", using a number from "account".',
    );

    return;
  }
  if (action === "remove") {
    pendingRemoval = target;
    print(`Remove ${target.title} from your account? [y/N]`);
  } else {
    await renameMember(target.id, name);
    print(`Renamed ${target.title} to "${name}".`);
  }
}

async function printAccount(print: (line: string) => void): Promise<void> {
  const status = await getAccountStatus();
  if (!status.linked && status.reset) {
    print(describeReset(status.reset));

    return;
  }
  if (!status.linked) {
    print('Not linked to an account. Type "login" to link this computer.');

    return;
  }
  print(
    `Linked as "${status.name}". Account safety code: ${status.safety_code}`,
  );
  const tunnel = getManagedTunnelState();
  print(
    tunnel.phase === "running" && tunnel.url
      ? `Tunnel: ${tunnel.url}`
      : `Tunnel: ${tunnel.phase === "off" ? `off (${tunnel.reason ?? "off"})` : tunnel.phase}`,
  );
  const members = await numberedMembers();
  members.forEach((m, i) => print(`  ${i + 1}. ${m.line}`));
  if (members.length > 1) {
    print(
      'Type "account remove <number>" or "account rename <number> <name>" to change one.',
    );
  }
  const waiting = await listRequests().catch(() => []);
  if (waiting.length > 0) {
    print(`${waiting.length} waiting to join. Type "approve" to review.`);
  }
}

const SWITCHES: Record<string, (on: boolean) => AccountConfigPatch> = {
  enabled: (on) => ({ enabled: on }),
  lan: (on) => ({ publish: { lan: on } }),
  tailscale: (on) => ({ publish: { tailscale: on } }),
  cloudflare: (on) => ({ publish: { cloudflare: on } }),
  approve: (on) => ({ hosts_can_approve: on }),
};
const GRANTS = ["monitor", "control", "admin"] as const;

/** `account set <key> <value>`: the settings of §8 from the terminal. */
function settingPatch(key: string, value: string): AccountConfigPatch | null {
  if (SWITCHES[key] && (value === "on" || value === "off")) {
    return SWITCHES[key](value === "on");
  }
  const grant = GRANTS.find((g) => g === value);
  if (key === "ios" && grant && grant !== "admin") {
    return { grants: { ios: grant } };
  }
  if (key === "desktop" && grant) {
    return { grants: { desktop: grant } };
  }
  if (key === "service") {
    return { service_url: value === "default" ? "" : value };
  }

  return null;
}

async function setSetting(
  args: string[],
  print: (line: string) => void,
): Promise<void> {
  if (args[0] === "name" && args.length > 1) {
    const name = args.slice(1).join(" ");
    const status = await setComputerName(
      name === "default" ? null : name,
      "terminal",
    );
    print(`This computer is now called "${status.name}".`);

    return;
  }
  if (args[0] === "tunnel" && (args[1] === "on" || args[1] === "off")) {
    await switchManagedTunnel(args[1] === "on", "terminal");
    print("Saved.");

    return;
  }
  const patch = settingPatch(args[0] ?? "", args[1] ?? "");
  if (!patch) {
    print(
      "account set enabled|lan|tailscale|cloudflare|approve|tunnel on|off, account set ios monitor|control, account set desktop monitor|control|admin, account set service <url>|default, account set name <name>|default",
    );

    return;
  }
  await setAccountConfig(patch);
  print("Saved.");
}

async function approve(
  arg: string,
  print: (line: string) => void,
): Promise<void> {
  const requests = await listRequests();
  if (requests.length === 0) {
    print("Nothing is waiting to join your account.");

    return;
  }
  const index = arg ? Number(arg) - 1 : 0;
  if (requests.length > 1 && !arg) {
    requests.forEach((r, i) =>
      print(
        `  ${i + 1}. ${r.subject_app_label} on ${r.subject_name} (${noun(r.subject_role)})`,
      ),
    );
    print('Type "approve <number>".');

    return;
  }
  const request = requests[index];
  if (!request) {
    print("No such request.");

    return;
  }
  await approveJoin(request.request_id, "terminal");
}

/**
 * Handle one console line if it belongs to the account flow. Returns false
 * for anything else so the pairing console can answer it.
 */
export function attachConsoleAccount(
  print: (line: string) => void,
): (input: string) => boolean {
  let shownReset: number | null = null;
  let reminder: NodeJS.Timeout | null = null;
  const remindWhile = (state: AccountLinkState) => {
    if (reminder) {
      clearInterval(reminder);
      reminder = null;
    }
    const line = linkReminder(state);
    if (line) {
      reminder = setInterval(() => {
        const again = linkReminder(getLinkState());
        if (again) {
          print(again);
        }
      }, reminderMs);
      reminder.unref?.();
    }
  };
  addHostEventSink((channel, args) => {
    let line: string | null = null;
    if (channel === "account:status") {
      const reset = (args[0] as AccountStatus).reset ?? null;
      if (reset && reset.epoch !== shownReset) {
        line = describeReset(reset);
      }
      shownReset = reset?.epoch ?? null;
    } else if (channel === "account:link-state") {
      line = describeLink(args[0] as AccountLinkState);
      remindWhile(args[0] as AccountLinkState);
    } else if (channel === "account:approval-state") {
      line = describeApproval(args[0] as AccountApprovalState);
    }
    if (line) {
      print(line);
    }
  });
  const fail = (err: unknown) =>
    print(err instanceof Error ? err.message : String(err));

  return (input) => {
    const [word = "", arg = "", ...rest] = input.trim().split(/\s+/);
    const lower = word.toLowerCase();
    const answer = YES_NO[lower] ?? null;
    const link = getLinkState().kind;
    if (
      answer !== null &&
      (link === "awaiting_first" || link === "awaiting_sas")
    ) {
      confirmLink(answer).catch(fail);

      return true;
    }
    if (answer !== null && pendingRemoval) {
      confirmRemoval(answer, print).catch(fail);

      return true;
    }
    if (answer !== null && getApprovalState().kind === "awaiting_sas") {
      confirmJoin(answer).catch(fail);

      return true;
    }
    switch (lower) {
      case "login":
        startLink("cli").catch(fail);

        return true;
      case "logout":
        logout()
          .then(() => print("Unlinked from your account."))
          .catch(fail);

        return true;
      case "approve":
        approve(arg, print).catch(fail);

        return true;
      case "account":
        if (arg === "set") {
          setSetting(rest, print).catch(fail);
        } else if (arg === "remove" || arg === "rename") {
          changeMember(arg, rest, print).catch(fail);
        } else if (arg === "dismiss") {
          dismissReset()
            .then(() => print("Dismissed."))
            .catch(fail);
        } else {
          printAccount(print).catch(fail);
        }

        return true;
      case "cancel":
        if (link !== "idle" && link !== "linked") {
          cancelLink().catch(fail);

          return true;
        }

        return false;
      default:
        return false;
    }
  };
}
