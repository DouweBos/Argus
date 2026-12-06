/**
 * Approving another computer's link or a new device's join from this host's
 * console (§4.4, §5.8): the Electron window, the Mac app's local host, or
 * `argus-host approve`. Never reachable over the gateway — every command here
 * is host-tier.
 */

import type { JoinRequestRow } from "./client";
import { capture } from "@argus/host-kit";
import type {
  AccountApprovalState,
  AccountJoinRequest,
  AccountMember,
  AccountMemberRole,
  LogEntry,
} from "@argus/remote-protocol";
import {
  accountSas,
  entryHash,
  makeEntry,
  memberAppId,
  memberAppLabel,
  memberAppVerified,
  proofSigningBytes,
  verifyB64,
  verifyLog,
} from "@argus/remote-protocol";
import { AccountServiceError } from "./client";
import { memberClient, syncLog } from "./lifecycle";
import { appBucket } from "./memberApp";
import {
  emitAccountStatus,
  getApprovalState,
  setApprovalState,
} from "./status";
import { writeAccountRecord } from "./store";
import { currentRecord, currentState, isLinked, setTrust } from "./trust";

/** Where the approval was acted on, for telemetry. */
export type ApprovalSurface = "app" | "server_tray" | "terminal";

interface Pending {
  request: JoinRequestRow;
  sas: string;
  commit: string;
  head: { seq: number; hash: string };
  surface: ApprovalSurface;
}

let pending: Pending | null = null;
/** What each listed request is for, so a deny from the list can report it. */
const listedRoles = new Map<string, AccountMemberRole>();

/** Who the code is about: the computer of a link, else the joining device. */
function subjectOf(request: JoinRequestRow): AccountMember | null {
  return request.subject.host ?? request.subject.device ?? null;
}

function requireApprover() {
  const record = currentRecord();
  const state = currentState();
  if (!record || !state || !isLinked()) {
    throw "This computer isn't linked to an account";
  }
  if (!record.config.hosts_can_approve) {
    throw "Approving from this computer is turned off in its account settings";
  }

  return { record, state };
}

export async function listRequests(): Promise<AccountJoinRequest[]> {
  const record = currentRecord();
  if (!record || !isLinked()) {
    return [];
  }
  const { requests } = await memberClient(record).listJoins();
  const out: AccountJoinRequest[] = [];
  for (const r of requests) {
    const subject = subjectOf(r);
    // This window's own device never asks; anything else unproven isn't shown.
    if (!subject || subject.id === record.device?.id || !subjectProven(r)) {
      continue;
    }
    listedRoles.set(r.request_id, subject.role);
    out.push({
      request_id: r.request_id,
      kind: r.kind,
      subject_name: subject.name,
      subject_role: subject.role,
      subject_kind: subject.role === "device" ? subject.kind : subject.platform,
      subject_app: memberAppId(subject),
      subject_app_label: memberAppLabel(subject),
      status: r.status,
      created_at: r.created_at,
      expires_at: r.expires_at,
    });
  }

  return out;
}

/** Every member's proof and app must check out before this host vouches for it. */
function subjectProven(request: JoinRequestRow): boolean {
  const { host, device, proofs } = request.subject;
  if ((!host && !device) || !proofs) {
    return false;
  }

  return [host, device].every(
    (m) =>
      !m ||
      (verifyB64(proofSigningBytes(m), proofs[m.id] ?? "", m.sign_pub) &&
        memberAppVerified(m)),
  );
}

export async function approveJoin(
  requestId: string,
  surface: ApprovalSurface = "app",
): Promise<AccountApprovalState> {
  const { record } = requireApprover();
  const client = memberClient(record);
  const { requests } = await client.listJoins();
  const request = requests.find((r) => r.request_id === requestId);
  const subject = request ? subjectOf(request) : null;
  if (!request || !subject) {
    throw "That request is gone";
  }
  if (!subjectProven(request)) {
    throw "That request's keys don't check out";
  }
  await syncLog();
  const state = currentState();
  if (!state) {
    throw "This computer isn't linked to an account";
  }
  const { head } = await client.setApprover(requestId, record.host_id);
  if (head.seq !== state.head.seq || head.hash !== state.head.hash) {
    throw "The account changed while approving — try again";
  }
  const { sas, commit } = accountSas({
    account_id: state.account_id,
    epoch: state.epoch,
    head_hash: head.hash,
    approver_sign_pub: record.host_sign_pub,
    subject_sign_pub: subject.sign_pub,
    subject_noise_pub: subject.noise_pub,
    request_id: requestId,
  });
  pending = { request, sas, commit, head, surface };
  setApprovalState({
    kind: "awaiting_sas",
    request_id: requestId,
    sas,
    subject_name: subject.name,
    subject_role: subject.role,
    subject_app: memberAppId(subject),
    subject_app_label: memberAppLabel(subject),
  });

  return getApprovalState();
}

export async function confirmJoin(
  match: boolean,
): Promise<AccountApprovalState> {
  const current = pending;
  if (!current) {
    return getApprovalState();
  }
  pending = null;
  const requestId = current.request.request_id;
  if (!match) {
    await denyJoin(requestId, current.surface);

    return getApprovalState();
  }
  const { record, state } = requireApprover();
  const { host, device, proofs } = current.request.subject;
  const subject = subjectOf(current.request);
  if (!subject || !proofs) {
    throw "That request is gone";
  }
  const header = { account_id: state.account_id, epoch: state.epoch };
  const signer = { id: record.host_id, priv: record.host_sign_priv };
  // A link writes its computer first, then the window riding along with it.
  const members = [host, device].filter((m): m is AccountMember => !!m);
  const entries: LogEntry[] = [];
  let head = current.head;
  for (const member of members) {
    const entry = makeEntry({ ...header, head }, signer, {
      type: member.role === "host" ? "add_host" : "add_device",
      member,
      request_id: requestId,
      sas_commit: current.commit,
      proof: proofs[member.id],
    });
    entries.push(entry);
    head = { seq: head.seq + 1, hash: entryHash(entry.body) };
  }
  const next = verifyLog(entries, { prior: state });
  if (!next.ok) {
    setApprovalState({ kind: "error", message: "Couldn't build the entry" });

    return getApprovalState();
  }
  try {
    await memberClient(record).append(state.epoch, entries);
  } catch (err) {
    const conflict = err instanceof AccountServiceError && err.status === 409;
    setApprovalState({
      kind: "error",
      message: conflict
        ? "The account changed while approving — try again"
        : "Couldn't reach the account service",
    });

    return getApprovalState();
  }
  record.entries = [...record.entries, ...entries];
  await writeAccountRecord(record);
  setTrust(record, next.state);
  emitAccountStatus();
  capture("account_join_resolved", {
    action: "approved",
    approver: "host",
    subject: subject.role,
    surface: current.surface,
    subject_app: appBucket(memberAppId(subject)),
  });
  if (current.request.kind === "device") {
    setApprovalState({
      kind: "approved",
      request_id: requestId,
      subject_role: subject.role,
    });
  } else {
    setApprovalState({
      kind: "awaiting_subject",
      request_id: requestId,
      subject_name: subject.name,
      subject_role: subject.role,
      subject_app_label: memberAppLabel(subject),
    });
    awaitSubject(current.request, subject.role).catch(() => undefined);
  }

  return getApprovalState();
}

let subjectPollMs = 2_000;

/** Test-only: poll quickly. */
export function setSubjectPollMs(ms: number): void {
  subjectPollMs = ms;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms).unref?.());
}

/**
 * A computer finishes its own link only once its user confirms the code
 * there too; wait for that so this side doesn't call it done too early.
 */
async function awaitSubject(
  request: JoinRequestRow,
  role: AccountMemberRole,
): Promise<void> {
  const requestId = request.request_id;
  const done = () => {
    const state = getApprovalState();
    if (state.kind === "awaiting_subject" && state.request_id === requestId) {
      setApprovalState({
        kind: "approved",
        request_id: requestId,
        subject_role: role,
      });
    }
  };
  const record = currentRecord();
  while (record && Date.now() < request.expires_at) {
    const state = getApprovalState();
    if (state.kind !== "awaiting_subject" || state.request_id !== requestId) {
      return;
    }
    const status = await memberClient(record)
      .joinStatus(requestId)
      .catch(() => null);
    // An older service doesn't say; then there's nothing to wait for.
    if (!status || status.subject_confirmed !== false) {
      break;
    }
    await pause(subjectPollMs);
  }
  done();
}

export async function denyJoin(
  requestId: string,
  surface: ApprovalSurface = "app",
): Promise<void> {
  const { record } = requireApprover();
  if (pending?.request.request_id === requestId) {
    pending = null;
  }
  await memberClient(record).deny(requestId);
  capture("account_join_resolved", {
    action: "denied",
    approver: "host",
    subject: listedRoles.get(requestId) ?? "host",
    surface,
  });
  listedRoles.delete(requestId);
  setApprovalState({ kind: "idle" });
}

/** Clear a settled approval (approved or failed) once it has been read. */
export function dismissApproval(): void {
  if (!pending && getApprovalState().kind !== "idle") {
    setApprovalState({ kind: "idle" });
  }
}
