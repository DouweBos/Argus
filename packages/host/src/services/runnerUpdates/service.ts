/**
 * Agent runner updates: at launch and every few hours, asks each installed
 * runner CLI its version and the channel it came from for the newest, and
 * runs that channel's updater when asked (or on its own, in `auto` mode).
 */

import {
  execFileCli,
  resetCliResolution,
  resolveExecutable,
} from "@argus/host-kit";
import type {
  RunnerUpdate,
  RunnerUpdateMode,
  RunnerUpdatesState,
  RunnerUpdateStep,
} from "@argus/remote-protocol";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { appState } from "../../state";
import { isAgentBusy } from "../agent/busy";
import { loadAppSettings, saveAppSettings } from "../appSettings/store";
import {
  forgetRunnerAvailability,
  getRunnerById,
  runnerIcon,
} from "../llm/registry";
import { telemetryRunner } from "../llm/runnerAccounts";
import { capture } from "../telemetry/telemetry";
import { type UpdatableRunner, updatableRunners } from "./catalog";
import { isDismissed, withDismissal } from "./dismissals";
import { detectInstallMethod, type InstallInfo } from "./installMethod";
import {
  installedVersion,
  latestVersion,
  managerEnv,
  updateCommand,
} from "./sources";
import { isNewer } from "./version";

export const RUNNER_UPDATES_CHANGED = "runner-updates:changed";

const FIRST_CHECK_MS = 20_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const BUSY_POLL_MS = 5_000;
const BUSY_WAIT_MAX_MS = 30 * 60 * 1000;
const UPDATE_TIMEOUT_MS = 10 * 60 * 1000;

const STEPS: RunnerUpdateStep[] = ["waiting", "installing", "verifying"];

interface Entry {
  update: RunnerUpdate;
  runner: UpdatableRunner;
  install: InstallInfo;
  binPath: string;
}

const entries = new Map<string, Entry>();
/** Runner + version pairs already reported available this run. */
const reported = new Set<string>();
let checkedAt: number | null = null;
let checking: Promise<void> | null = null;
let first: NodeJS.Timeout | null = null;
let ticker: NodeJS.Timeout | null = null;

export function runnerUpdateMode(): RunnerUpdateMode {
  return loadAppSettings().runner_update_mode ?? "check";
}

function dismissals(): Record<string, string> {
  return loadAppSettings().runner_updates_dismissed ?? {};
}

/** Agents on the runner, or on a custom runner derived from it. */
function agentCounts(runnerId: string): { busy: number; running: number } {
  let busy = 0;
  let running = 0;
  for (const agent of appState.agents.values()) {
    const { id, baseRunnerId } = agent.runner;
    if (id !== runnerId && baseRunnerId !== runnerId) {
      continue;
    }
    if (agent.status !== "stopped" && agent.status !== "error") {
      running++;
    }
    if (isAgentBusy(agent)) {
      busy++;
    }
  }

  return { busy, running };
}

export function runnerUpdatesState(): RunnerUpdatesState {
  const dismissed = dismissals();
  const updates = [...entries.values()]
    .filter(
      ({ update: u }) =>
        u.status !== "available" ||
        !isDismissed(dismissed, u.runnerId, u.latestVersion),
    )
    .map(({ update }) => {
      const { busy, running } = agentCounts(update.runnerId);

      return { ...update, busyAgents: busy, runningAgents: running };
    });

  return { updates, checkedAt, checking: checking !== null };
}

function announce(): void {
  emitHostEvent(RUNNER_UPDATES_CHANGED, runnerUpdatesState());
}

/** `mise`'s shims all point at `mise` itself; ask it for the real binary. */
async function unshim(bin: string, realPath: string): Promise<string> {
  if (!/^mise(\.exe)?$/i.test(path.basename(realPath))) {
    return realPath;
  }
  try {
    const { stdout } = await execFileCli(realPath, ["which", bin], {
      timeout: 15_000,
    });

    return await fs.promises.realpath(stdout.trim());
  } catch {
    return realPath;
  }
}

async function probe(runner: UpdatableRunner): Promise<Entry | null> {
  const binPath = await resolveExecutable(runner.bin);
  if (!binPath) {
    return null;
  }
  const realPath = await unshim(
    runner.bin,
    await fs.promises.realpath(binPath).catch(() => binPath),
  );
  const detected = detectInstallMethod({
    binPath,
    realPath,
    npmPackage: runner.npmPackage,
    selfUpdates: runner.selfUpdates,
    home: os.homedir(),
    platform: process.platform,
    exists: fs.existsSync,
  });
  if (!detected) {
    return null;
  }
  const [installed, latest] = await Promise.all([
    installedVersion(binPath),
    latestVersion(runner, detected),
  ]);
  if (!installed || !latest || !isNewer(latest, installed)) {
    return null;
  }
  const registered = getRunnerById(runner.id);

  return {
    runner,
    install: detected,
    binPath,
    update: {
      runnerId: runner.id,
      displayName: registered?.displayName ?? runner.displayName,
      icon: registered ? runnerIcon(registered) : null,
      installedVersion: installed,
      latestVersion: latest,
      method: detected.method,
      status: "available",
      step: null,
      stepLabel: null,
      stepIndex: 0,
      stepCount: STEPS.length,
      startedAt: null,
      error: null,
      busyAgents: 0,
      runningAgents: 0,
    },
  };
}

async function runCheck(): Promise<void> {
  const found = await Promise.all(
    updatableRunners().map((r) =>
      probe(r).catch((e: unknown) => {
        warn(`[runnerUpdates] ${r.id}: ${String(e)}`);

        return null;
      }),
    ),
  );
  for (const [id, entry] of entries) {
    if (entry.update.status !== "updating") {
      entries.delete(id);
    }
  }
  for (const entry of found) {
    if (entry && entries.get(entry.runner.id)?.update.status !== "updating") {
      entries.set(entry.runner.id, entry);
      const key = `${entry.runner.id}@${entry.update.latestVersion}`;
      if (!reported.has(key)) {
        reported.add(key);
        capture("runner_update_available", {
          runner: telemetryRunner(entry.runner.id),
          method: entry.install.method,
        });
      }
    }
  }
  checkedAt = Date.now();
}

/** One check at a time; a second caller waits for the one under way. */
export async function checkRunnerUpdates(): Promise<RunnerUpdatesState> {
  if (!checking) {
    checking = runCheck()
      .catch((e: unknown) => warn(`[runnerUpdates] check: ${String(e)}`))
      .finally(() => {
        checking = null;
        announce();
      });
    announce();
  }
  await checking;
  if (runnerUpdateMode() === "auto") {
    autoUpdate();
  }

  return runnerUpdatesState();
}

function autoUpdate(): void {
  const dismissed = dismissals();
  for (const { update: u } of entries.values()) {
    if (
      u.status === "available" &&
      !isDismissed(dismissed, u.runnerId, u.latestVersion)
    ) {
      startRunnerUpdate(u.runnerId, "auto").catch(() => {});
    }
  }
}

const STEP_LABELS: Record<RunnerUpdateStep, (e: Entry) => string> = {
  waiting: (e) => {
    const { busy } = agentCounts(e.runner.id);

    return `Waiting for ${busy} ${busy === 1 ? "agent" : "agents"} to finish ${busy === 1 ? "its" : "their"} turn`;
  },
  installing: (e) =>
    e.install.method === "native"
      ? `Running ${e.update.displayName}'s updater`
      : `Installing v${e.update.latestVersion}`,
  verifying: () => "Checking the installed version",
};

function setStep(entry: Entry, step: RunnerUpdateStep): void {
  entry.update = {
    ...entry.update,
    step,
    stepLabel: STEP_LABELS[step](entry),
    stepIndex: STEPS.indexOf(step),
  };
  announce();
}

/** Never mid-turn: a turn that spawns the CLI again would pick up a half-installed one. */
async function waitForIdleAgents(entry: Entry): Promise<void> {
  const deadline = Date.now() + BUSY_WAIT_MAX_MS;
  while (agentCounts(entry.runner.id).busy > 0) {
    if (Date.now() > deadline) {
      throw "Agents kept working for 30 minutes. Try again once they finish.";
    }
    setStep(entry, "waiting");
    await new Promise((r) => setTimeout(r, BUSY_POLL_MS));
  }
}

function lastLines(text: string): string {
  return text.trim().split(/\r?\n/).slice(-2).join(" ").slice(0, 300);
}

async function install(entry: Entry): Promise<void> {
  const cmd = await updateCommand(entry.runner, entry.install, entry.binPath);
  if (!cmd) {
    throw `Couldn't find ${entry.install.method} to update ${entry.update.displayName} with.`;
  }
  setStep(entry, "installing");
  try {
    await execFileCli(cmd.command, cmd.args, {
      timeout: UPDATE_TIMEOUT_MS,
      env: managerEnv(cmd.command),
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message?: string };
    throw (
      lastLines(err.stderr || err.stdout || "") ||
      err.message ||
      "The update failed."
    );
  }
}

async function verify(entry: Entry): Promise<string> {
  setStep(entry, "verifying");
  resetCliResolution();
  forgetRunnerAvailability(entry.runner.id);
  const binPath = (await resolveExecutable(entry.runner.bin)) ?? entry.binPath;
  const now = await installedVersion(binPath);
  if (!now || !isNewer(now, entry.update.installedVersion)) {
    throw `Still on v${entry.update.installedVersion} after updating.`;
  }

  return now;
}

function durationBucket(ms: number): "<10s" | "10-30s" | "30-90s" | "90s+" {
  if (ms < 10_000) {
    return "<10s";
  }
  if (ms < 30_000) {
    return "10-30s";
  }

  return ms < 90_000 ? "30-90s" : "90s+";
}

async function run(entry: Entry, trigger: "auto" | "manual"): Promise<void> {
  const startedAt = Date.now();
  let success = false;
  try {
    await waitForIdleAgents(entry);
    await install(entry);
    const version = await verify(entry);
    entry.update = {
      ...entry.update,
      status: "updated",
      installedVersion: version,
      step: null,
      stepLabel: null,
      error: null,
    };
    success = true;
  } catch (e) {
    entry.update = {
      ...entry.update,
      status: "failed",
      step: null,
      stepLabel: null,
      error: typeof e === "string" ? e : String(e),
    };
  }
  capture("runner_updated", {
    runner: telemetryRunner(entry.runner.id),
    method: entry.install.method,
    success,
    trigger,
    duration_bucket: durationBucket(Date.now() - startedAt),
  });
  emitHostEvent("llm:runners_changed", { runnerId: entry.runner.id });
  announce();
}

/** Returns once the update is under way; `runner-updates:changed` carries its progress. */
export async function startRunnerUpdate(
  runnerId: string,
  trigger: "auto" | "manual" = "manual",
): Promise<RunnerUpdatesState> {
  const entry = entries.get(runnerId);
  if (!entry) {
    throw "There's no update for that runner. Check again.";
  }
  if (entry.update.status === "updating") {
    return runnerUpdatesState();
  }
  entry.update = {
    ...entry.update,
    status: "updating",
    startedAt: Date.now(),
    error: null,
  };
  setStep(entry, agentCounts(runnerId).busy > 0 ? "waiting" : "installing");
  run(entry, trigger).catch((e: unknown) =>
    warn(`[runnerUpdates] ${runnerId}: ${String(e)}`),
  );

  return runnerUpdatesState();
}

/** Hides the runner's update until a newer version comes out; finished rows just go. */
export function dismissRunnerUpdate(runnerId: string): RunnerUpdatesState {
  const entry = entries.get(runnerId);
  if (entry && entry.update.status !== "updating") {
    if (entry.update.status === "available") {
      saveAppSettings({
        runner_updates_dismissed: withDismissal(
          dismissals(),
          runnerId,
          entry.update.latestVersion,
        ),
      });
      capture("runner_update_dismissed", {
        runner: telemetryRunner(runnerId),
      });
    } else {
      entries.delete(runnerId);
    }
    announce();
  }

  return runnerUpdatesState();
}

/** Every row the card shows, in one go. */
export function dismissAllRunnerUpdates(): RunnerUpdatesState {
  for (const update of runnerUpdatesState().updates) {
    dismissRunnerUpdate(update.runnerId);
  }

  return runnerUpdatesState();
}

function scheduledCheck(): void {
  if (runnerUpdateMode() !== "off") {
    checkRunnerUpdates().catch(() => {});
  }
}

/** The setting changed: `off` clears the card, anything else looks now. */
export function runnerUpdateModeChanged(): void {
  if (runnerUpdateMode() === "off") {
    for (const [id, entry] of entries) {
      if (entry.update.status !== "updating") {
        entries.delete(id);
      }
    }
    announce();
  } else {
    checkRunnerUpdates().catch(() => {});
  }
}

export function startRunnerUpdates(): void {
  first = setTimeout(scheduledCheck, FIRST_CHECK_MS);
  ticker = setInterval(scheduledCheck, CHECK_INTERVAL_MS);
  first.unref?.();
  ticker.unref?.();
}

export function stopRunnerUpdates(): void {
  if (first) {
    clearTimeout(first);
  }
  if (ticker) {
    clearInterval(ticker);
  }
  first = null;
  ticker = null;
}

export const __test = { entries, reset: () => entries.clear() };
