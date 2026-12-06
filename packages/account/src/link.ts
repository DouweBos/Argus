/**
 * Linking this host to an account with a code (§5.2a): the state machine the
 * Electron window, the Mac app, the menu bar and `argus-host login` all
 * drive, the way `serverPairing.ts` serves pairing.
 *
 *   idle → awaiting_claim(code) → awaiting_first (empty account)  → linked
 *                               → awaiting_sas → awaiting_approval → linked
 */

import type { RequestStatus } from "./client";
import type { AccountRecord } from "./store";
import { warn } from "@argus/host-kit";
import { capture } from "@argus/host-kit";
import type {
  AccountLinkState,
  AccountLinkSurface,
  DeviceMember,
  HostMember,
  LogEntry,
} from "@argus/remote-protocol";
import {
  accountSas,
  admitsMember,
  makeEntry,
  makeProof,
  memberAppId,
  memberAppLabel,
  sameMemberApp,
  safetyCode,
  verifyLog,
} from "@argus/remote-protocol";
import { AccountClient, AccountServiceError } from "./client";
import { adoptAccount, memberClient } from "./lifecycle";
import { appBucket, memberApp } from "./memberApp";
import { refreshBeforeLink } from "./reset";
import { getLinkState, setLinkState } from "./status";
import {
  deviceMember,
  ensureAccountRecord,
  ensureDevice,
  hostMember,
  resetAccountRecord,
  serviceUrl,
  writeAccountRecord,
} from "./store";
import { isLinked } from "./trust";

/** Opens the claim page for an in-app link; the host points it at the user's browser. */
let openBrowser: (url: string) => Promise<void> = async () => undefined;

export function setLinkBrowserOpener(fn: (url: string) => Promise<void>): void {
  openBrowser = fn;
}

export type LinkSurface = AccountLinkSurface | "paired" | "server_tray";
type FailStage =
  | "already_member"
  | "claim_timeout"
  | "denied"
  | "network"
  | "sas_rejected"
  | "start"
  | "verify";

/** Consecutive poll failures before giving up. */
const MAX_POLL_FAILURES = 12;
/** Never poll faster than this, whatever interval the service asks for. */
let pollFloorMs = 2_000;

/** Test-only: poll quickly. */
export function setLinkPollFloorMs(ms: number): void {
  pollFloorMs = ms;
}

interface PendingSas {
  sas: string;
  commit: string;
  approverId: string;
  approverRole: "device" | "host";
  headHash: string;
}

interface Session {
  requestId: string;
  client: AccountClient;
  record: AccountRecord;
  host: HostMember;
  device: DeviceMember | null;
  surface: LinkSurface;
  intervalMs: number;
  timer: NodeJS.Timeout | null;
  failures: number;
  status: RequestStatus | null;
  pending: PendingSas | null;
  confirmed: PendingSas | null;
  approved: boolean;
  busy: boolean;
}

let session: Session | null = null;

export function linkInProgress(): boolean {
  return session !== null;
}

function stop(): void {
  if (session?.timer) {
    clearTimeout(session.timer);
  }
  session = null;
}

function fail(stage: FailStage, message: string): AccountLinkState {
  capture("account_link_failed", { stage });
  stop();
  setLinkState({ kind: "error", message });

  return getLinkState();
}

function schedule(s: Session): void {
  s.timer = setTimeout(() => {
    poll(s).catch(() => undefined);
  }, s.intervalMs);
  s.timer.unref?.();
}

export async function startLink(
  surface: LinkSurface,
): Promise<AccountLinkState> {
  await refreshBeforeLink();
  if (isLinked()) {
    throw "This computer is already linked to an account";
  }
  if (session) {
    await cancelLink();
  }
  const record = await ensureAccountRecord();
  if (record.pending_link) {
    const resumed = await resumeLink(record, surface);
    if (resumed && resumed !== "unreachable") {
      return resumed;
    }
  }
  const withDevice = surface === "electron";
  if (withDevice) {
    ensureDevice(record);
    await writeAccountRecord(record);
  }
  const host = await hostMember(record);
  const device =
    withDevice && record.device ? deviceMember(record.device, host.name) : null;
  const proofs: Record<string, string> = {
    [host.id]: makeProof(host, record.host_sign_priv),
  };
  if (device && record.device) {
    proofs[device.id] = makeProof(device, record.device.sign_priv);
  }
  const client = new AccountClient(serviceUrl(record), {
    sign_priv: record.host_sign_priv,
    sign_pub: record.host_sign_pub,
    member_id: null,
  });
  let start;
  try {
    start = await client.linkStart(
      device ? { host, device } : { host },
      proofs,
    );
  } catch (err) {
    warn(`[account] link start failed: ${(err as Error).message}`);
    if (err instanceof AccountServiceError && err.status === 409) {
      const resumed = await resumeLink(record, surface);
      if (resumed === "unreachable") {
        return fail("network", "Couldn't reach the account service");
      }

      return resumed ?? staleMember(record, host);
    }

    return fail(
      err instanceof AccountServiceError ? "start" : "network",
      "Couldn't reach the account service",
    );
  }
  capture("account_link_started", { surface });
  const s: Session = {
    requestId: start.request_id,
    client,
    record,
    host,
    device,
    surface,
    intervalMs: Math.max(pollFloorMs, start.interval * 1000),
    timer: null,
    failures: 0,
    status: null,
    pending: null,
    confirmed: null,
    approved: false,
    busy: false,
  };
  session = s;
  setLinkState({
    kind: "awaiting_claim",
    user_code: start.user_code,
    verification_uri: start.verification_uri,
    verification_uri_complete: start.verification_uri_complete,
    expires_at: Date.now() + start.expires_in * 1000,
  });
  if (surface === "electron") {
    openBrowser(start.verification_uri_complete).catch(() => undefined);
  }
  schedule(s);

  return getLinkState();
}

async function poll(s: Session): Promise<void> {
  if (session !== s) {
    return;
  }
  let status: RequestStatus;
  try {
    status = await s.client.linkStatus(s.requestId);
    s.failures = 0;
  } catch {
    s.failures += 1;
    if (s.failures >= MAX_POLL_FAILURES) {
      fail("network", "Lost contact with the account service");
    } else {
      schedule(s);
    }

    return;
  }
  if (session !== s) {
    return;
  }
  s.status = status;
  switch (status.status) {
    case "denied":
      fail("denied", "The link was declined");

      return;
    case "expired":
      fail("claim_timeout", "The code expired before it was approved");

      return;
    case "claimed":
      if (status.account_empty && getLinkState().kind === "awaiting_claim") {
        setLinkState({ kind: "awaiting_first" });
      }
      break;
    case "approving":
      await onApproving(s, status);
      break;
    case "approved":
      s.approved = true;
      if (s.confirmed) {
        await finish(s);
      }
      break;
    case "pending":
      break;
  }
  if (session === s) {
    schedule(s);
  }
}

/** An approver picked the request up: show the code both sides compare. */
async function onApproving(s: Session, status: RequestStatus): Promise<void> {
  const { approver, head, account_id: accountId, epoch } = status;
  if (!approver || !head || !accountId || epoch === undefined) {
    return;
  }
  if (
    s.pending?.approverId === approver.id &&
    s.pending.headHash === head.hash
  ) {
    return;
  }
  // The approver must be a live member of a log that verifies up to `head`.
  const entries = await s.client.log(epoch, -1).catch(() => null);
  if (!entries || session !== s) {
    return;
  }
  const result = verifyLog(entries);
  const member = result.ok ? result.state.members[approver.id] : undefined;
  if (
    !result.ok ||
    result.state.account_id !== accountId ||
    result.state.head.hash !== head.hash ||
    !member?.live ||
    member.member.sign_pub !== approver.sign_pub
  ) {
    if (!result.ok) {
      capture("account_log_rejected", { reason: result.reason });
    }
    fail("verify", "The account's log didn't check out");

    return;
  }
  const { sas, commit } = accountSas({
    account_id: accountId,
    epoch,
    head_hash: head.hash,
    approver_sign_pub: approver.sign_pub,
    subject_sign_pub: s.host.sign_pub,
    subject_noise_pub: s.host.noise_pub,
    request_id: s.requestId,
  });
  s.pending = {
    sas,
    commit,
    approverId: approver.id,
    approverRole: member.member.role,
    headHash: head.hash,
  };
  s.confirmed = null;
  // Kept so a restart before "y" can still adopt this approval (`resumeLink`).
  s.record.pending_link = {
    request_id: s.requestId,
    sas_commit: commit,
    approver_id: approver.id,
  };
  await writeAccountRecord(s.record);
  setLinkState({
    kind: "awaiting_sas",
    sas,
    approver_name: member.member.name,
    approver_app: memberAppId(member.member),
    approver_app_label: memberAppLabel(member.member),
  });
}

/** The user answered the console prompt (codes match / become the first). */
export async function confirmLink(match: boolean): Promise<AccountLinkState> {
  const s = session;
  const state = getLinkState();
  if (!s || s.busy) {
    return state;
  }
  if (!match) {
    await s.client.linkCancel(s.requestId).catch(() => undefined);
    await forgetPending(s);

    return state.kind === "awaiting_sas"
      ? fail("sas_rejected", "The codes didn't match, so nothing was linked")
      : cancelLink();
  }
  if (state.kind === "awaiting_first") {
    return writeGenesis(s);
  }
  if (state.kind === "awaiting_sas" && s.pending) {
    s.confirmed = s.pending;
    setLinkState({ kind: "awaiting_approval" });
    // Lets the approving device stop waiting on this side; older services lack it.
    s.client.linkConfirm(s.requestId).catch(() => undefined);
    if (s.approved) {
      await finish(s);
    }
  }

  return getLinkState();
}

async function forgetPending(s: Session): Promise<void> {
  if (s.record.pending_link?.request_id === s.requestId) {
    s.record.pending_link = null;
    await writeAccountRecord(s.record);
  }
}

function linkKind(s: Session): "computer" | "host" {
  return s.device ? "computer" : "host";
}

/** Empty account: this host becomes its first member (TOFU, §5.1). */
async function writeGenesis(s: Session): Promise<AccountLinkState> {
  const accountId = s.status?.account_id;
  const epoch = s.status?.epoch ?? 0;
  if (!accountId) {
    return getLinkState();
  }
  s.busy = true;
  const header = { account_id: accountId, epoch };
  const signer = { id: s.host.id, priv: s.record.host_sign_priv };
  const entries: LogEntry[] = [
    makeEntry({ ...header, head: null }, signer, {
      type: "genesis",
      member: s.host,
    }),
  ];
  if (s.device && s.record.device) {
    const first = verifyLog(entries);
    if (first.ok) {
      entries.push(
        makeEntry({ ...header, head: first.state.head }, signer, {
          type: "add_device",
          member: s.device,
          request_id: s.requestId,
          sas_commit: "",
          proof: makeProof(s.device, s.record.device.sign_priv),
        }),
      );
    }
  }
  const result = verifyLog(entries);
  try {
    await s.client.append(epoch, entries);
  } catch (err) {
    s.busy = false;
    const conflict = err instanceof AccountServiceError && err.status === 409;

    return fail(
      conflict ? "verify" : "network",
      conflict
        ? "Another device set up this account first — start again"
        : "Couldn't reach the account service",
    );
  }
  if (!result.ok) {
    return fail("verify", "Couldn't build the account log");
  }
  s.record.pending_link = null;
  await adoptAccount(s.record, entries, result.state);
  capture("account_linked", {
    app: appBucket(memberApp().id),
    via: s.surface === "paired" ? "paired" : "browser",
    first_member: true,
    kind: linkKind(s),
  });
  stop();
  setLinkState({ kind: "linked" });

  return getLinkState();
}

/** Approved and confirmed: verify the log from genesis and adopt it. */
async function finish(s: Session): Promise<void> {
  const confirmed = s.confirmed;
  const epoch = s.status?.epoch;
  if (!confirmed || epoch === undefined || s.busy) {
    return;
  }
  s.busy = true;
  let entries: LogEntry[];
  try {
    entries = await s.client.log(epoch, -1);
  } catch {
    s.busy = false;

    return;
  }
  const result = verifyLog(entries);
  if (!result.ok) {
    capture("account_log_rejected", { reason: result.reason });
    fail("verify", "The account's log didn't check out");

    return;
  }
  const ownEntry = result.state.members[s.host.id];
  const admitted =
    admitsMember(result.state, s.host.id, {
      request_id: s.requestId,
      sas_commit: confirmed.commit,
    }) &&
    ownEntry?.added_by === confirmed.approverId &&
    ownEntry.member.sign_pub === s.host.sign_pub &&
    ownEntry.member.noise_pub === s.host.noise_pub &&
    sameMemberApp(ownEntry.member, s.host);
  if (!admitted) {
    capture("account_log_rejected", { reason: "sas_mismatch" });
    fail("verify", "The approval doesn't match the code you confirmed");

    return;
  }
  s.record.pending_link = null;
  await adoptAccount(s.record, entries, result.state);
  let via: "app" | "host" | "paired" = "app";
  if (s.surface === "paired") {
    via = "paired";
  } else if (confirmed.approverRole === "host") {
    via = "host";
  }
  capture("account_linked", {
    app: appBucket(memberApp().id),
    via,
    first_member: false,
    kind: linkKind(s),
  });
  stop();
  setLinkState({ kind: "linked" });
}

/**
 * This host is already a member: a link approved before it finished here (a
 * restart before "y"). Adopt it when the log admits this host through the code
 * it showed, exactly as `finish` would; null when that can't be shown.
 */
async function resumeLink(
  record: AccountRecord,
  surface: LinkSurface,
): Promise<AccountLinkState | "unreachable" | null> {
  const pending = record.pending_link;
  let log;
  try {
    log = await memberClient(record).currentLog();
  } catch (err) {
    return err instanceof AccountServiceError ? null : "unreachable";
  }
  const result = verifyLog(log.entries);
  if (!result.ok) {
    capture("account_log_rejected", { reason: result.reason });

    return null;
  }
  const own = result.state.members[record.host_id];
  const host = await hostMember(record);
  const admitted =
    !!pending &&
    admitsMember(result.state, record.host_id, pending) &&
    own?.added_by === pending.approver_id &&
    own.member.sign_pub === host.sign_pub &&
    own.member.noise_pub === host.noise_pub &&
    sameMemberApp(own.member, host);
  if (!admitted) {
    return null;
  }
  record.pending_link = null;
  await adoptAccount(record, log.entries, result.state);
  capture("account_linked", {
    app: appBucket(memberApp().id),
    via: "resumed",
    first_member: false,
    kind:
      record.device && result.state.members[record.device.id]
        ? "computer"
        : "host",
  });
  stop();
  setLinkState({ kind: "linked", resumed: true });
  warn(
    `[account] resumed a link approved earlier (${surface}), account ${safetyCode(result.state.genesis_hash)}`,
  );

  return getLinkState();
}

/**
 * Already on an account, but nothing here proves which code approved it. Start
 * over with a fresh key so the next login works; the stale entry is removed by hand.
 */
async function staleMember(
  record: AccountRecord,
  host: HostMember,
): Promise<AccountLinkState> {
  await resetAccountRecord(record, record.reset_notice ?? null);

  return fail(
    "already_member",
    `An earlier link of this computer was approved but never finished here, so it can't be checked. In Argus on your phone or Mac, open Account and remove "${host.name}", then link again — this computer now uses a new key.`,
  );
}

/** `forget: false` on shutdown: an approval may still land, and the next login adopts it. */
export async function cancelLink(forget = true): Promise<AccountLinkState> {
  const s = session;
  stop();
  if (s) {
    await s.client.linkCancel(s.requestId).catch(() => undefined);
    if (forget) {
      await forgetPending(s);
    }
  }
  setLinkState({ kind: "idle" });

  return getLinkState();
}

/** The code of a link in progress (for `account.request_link`). */
export function pendingUserCode(): string | null {
  const state = getLinkState();

  return state.kind === "awaiting_claim" ? state.user_code : null;
}
