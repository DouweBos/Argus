/**
 * Browse the ACP Registry and add, update or remove its agents as runners.
 *
 * Third-party code: nothing installs without an explicit add. A binary with
 * a checksum in the registry must match it; one without is installed anyway,
 * its hash recorded and the agent shown as unverified.
 */

import {
  type RunnerIcon,
  type RunnerRegistryAgent,
  type RunnerRegistryListing,
  svgToRunnerIcon,
} from "@argus/remote-protocol";
import { RUNNER_MARKS } from "@argus/remote-protocol/runnerMarks";
import { emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { resolveBinary } from "../../dependencies/check";
import { capture } from "../../telemetry/telemetry";
import { forgetRunnerAvailability, syncCustomRunners } from "../registry";
import { loadRegistry } from "./fetch";
import { fetchRegistryIcon, loadRegistryMarks, registryMark } from "./icon";
import { installBinary, removeInstall } from "./install";
import {
  BUILT_IN_BY_REGISTRY_ID,
  chooseDistribution,
  type ChosenDistribution,
  type RegistryAgent,
} from "./schema";
import {
  deleteInstalledAgent,
  type InstalledRegistryAgent,
  listInstalledAgents,
  registryRunnerId,
  saveInstalledAgent,
} from "./store";

type Action = "add" | "remove" | "update";

interface Job {
  status: "failed" | "installing";
  error: string | null;
  done: Promise<void>;
}

const jobs = new Map<string, Job>();

export interface RegistryDeps {
  fetcher?: typeof fetch;
  /** Whether `npx` / `uvx` is on PATH. */
  hasCommand?: (bin: string) => Promise<boolean>;
}

let deps: RegistryDeps = {};

/** Tests only. */
export function setRegistryDeps(next: RegistryDeps): void {
  deps = next;
  jobs.clear();
}

/** Tests only: resolves once the agent's background install settles. */
export async function registryJobSettled(id: string): Promise<void> {
  await jobs.get(id)?.done;
}

export async function listRegistry(
  opts: { refresh?: boolean } = {},
): Promise<RunnerRegistryListing> {
  const snapshot = await loadRegistry({
    refresh: opts.refresh,
    fetcher: deps.fetcher,
  });
  const installed = new Map(
    listInstalledAgents().map((a) => [a.registryId, a]),
  );
  await loadRegistryMarks(
    snapshot.agents
      .filter((a) => !BUILT_IN_BY_REGISTRY_ID[a.id])
      .map((a) => a.icon),
    deps.fetcher,
  );

  return {
    agents: snapshot.agents.map((a) => describe(a, installed.get(a.id))),
    fetchedAt: snapshot.fetchedAt,
    offline: snapshot.offline,
  };
}

function describe(
  agent: RegistryAgent,
  installed: InstalledRegistryAgent | undefined,
): RunnerRegistryAgent {
  const chosen = chooseDistribution(agent);
  const job = jobs.get(agent.id);

  return {
    id: agent.id,
    name: agent.name,
    version: agent.version,
    description: agent.description,
    repository: agent.repository,
    website: agent.website,
    license: agent.license,
    licenseUrl: agent.licenseUrl,
    authors: agent.authors,
    icon: agent.icon,
    mark: markFor(agent, installed),
    distribution: chosen?.kind ?? null,
    unverified: installed
      ? installed.distribution === "binary" && !installed.verified
      : chosen?.kind === "binary" && !chosen.binary.sha256,
    builtInRunnerId: BUILT_IN_BY_REGISTRY_ID[agent.id] ?? null,
    installed: installed
      ? {
          version: installed.version,
          runnerId: registryRunnerId(installed.registryId),
          distribution: installed.distribution,
        }
      : null,
    updateAvailable: !!installed && installed.version !== agent.version,
    status: job?.status ?? "idle",
    error: job?.error ?? null,
  };
}

/** A built-in's vendored mark, the installed copy's, or the registry's own. */
function markFor(
  agent: RegistryAgent,
  installed: InstalledRegistryAgent | undefined,
): RunnerIcon | null {
  const builtIn = BUILT_IN_BY_REGISTRY_ID[agent.id];
  if (builtIn) {
    return RUNNER_MARKS[builtIn] ?? null;
  }
  const own = installed?.iconSvg ? svgToRunnerIcon(installed.iconSvg) : null;

  return own ?? registryMark(agent.icon);
}

async function findAgent(id: string): Promise<RegistryAgent> {
  const { agents } = await loadRegistry({ fetcher: deps.fetcher });
  const agent = agents.find((a) => a.id === id);
  if (!agent) {
    throw `${id} isn't in the ACP Registry`;
  }

  return agent;
}

async function describeById(id: string): Promise<RunnerRegistryAgent> {
  const agent = await findAgent(id);

  return describe(
    agent,
    listInstalledAgents().find((a) => a.registryId === id),
  );
}

export async function addRegistryAgent(
  id: string,
): Promise<RunnerRegistryAgent> {
  const agent = await findAgent(id);
  if (BUILT_IN_BY_REGISTRY_ID[id]) {
    throw `${agent.name} is already built in to Argus`;
  }
  if (listInstalledAgents().some((a) => a.registryId === id)) {
    throw `${agent.name} is already added`;
  }

  return start("add", agent);
}

export async function updateRegistryAgent(
  id: string,
): Promise<RunnerRegistryAgent> {
  const agent = await findAgent(id);
  const current = listInstalledAgents().find((a) => a.registryId === id);
  if (!current) {
    throw `${agent.name} isn't added`;
  }
  if (current.version === agent.version) {
    return describeById(id);
  }

  return start("update", agent, current);
}

export async function removeRegistryAgent(
  id: string,
): Promise<RunnerRegistryAgent | null> {
  if (jobs.get(id)?.status === "installing") {
    throw "Wait for the install to finish first";
  }
  const current = listInstalledAgents().find((a) => a.registryId === id);
  if (!current) {
    throw `${id} isn't added`;
  }
  deleteInstalledAgent(id);
  removeInstall(id);
  jobs.delete(id);
  changed(id);
  capture("runner_registry_acted", {
    action: "remove",
    success: true,
    distribution: current.distribution,
  });

  return describeById(id).catch(() => null);
}

/**
 * Validates synchronously (anything wrong throws to the caller), then runs
 * the install in the background: a binary download can outlast a request.
 */
async function start(
  action: Action,
  agent: RegistryAgent,
  previous?: InstalledRegistryAgent,
): Promise<RunnerRegistryAgent> {
  if (jobs.get(agent.id)?.status === "installing") {
    throw `${agent.name} is already being installed`;
  }
  const chosen = chooseDistribution(agent);
  if (!chosen) {
    throw `${agent.name} has no build for this computer`;
  }
  if (chosen.kind !== "binary") {
    const hasCommand = deps.hasCommand ?? defaultHasCommand;
    if (!(await hasCommand(chosen.kind))) {
      fail(action, chosen.kind);
      throw chosen.kind === "npx"
        ? `${agent.name} runs through npx. Install Node.js so npx is on your PATH, then try again.`
        : `${agent.name} runs through uvx. Install uv so uvx is on your PATH, then try again.`;
    }
  }

  let settle!: () => void;
  const job: Job = {
    status: "installing",
    error: null,
    done: new Promise((resolve) => {
      settle = resolve;
    }),
  };
  jobs.set(agent.id, job);
  install(agent, chosen, previous)
    .then(() => {
      jobs.delete(agent.id);
      capture("runner_registry_acted", {
        action,
        success: true,
        distribution: chosen.kind,
      });
    })
    .catch((e: unknown) => {
      warn(`[acp-registry] ${action} ${agent.id} failed:`, e);
      job.status = "failed";
      job.error = typeof e === "string" ? e : String(e);
      fail(action, chosen.kind);
    })
    .finally(() => {
      changed(agent.id);
      settle();
    });

  return describeById(agent.id);
}

async function install(
  agent: RegistryAgent,
  chosen: ChosenDistribution,
  previous: InstalledRegistryAgent | undefined,
): Promise<void> {
  const base = {
    registryId: agent.id,
    name: agent.name,
    version: agent.version,
    license: agent.license,
    repository: agent.repository,
    iconSvg: await fetchRegistryIcon(agent.icon, deps.fetcher),
    installedAt: Date.now(),
  };
  if (chosen.kind === "binary") {
    const result = await installBinary(
      agent.id,
      agent.version,
      chosen.binary,
      deps.fetcher,
    );
    saveInstalledAgent({
      ...base,
      distribution: "binary",
      command: result.command,
      args: chosen.binary.args,
      env: chosen.binary.env,
      sha256: result.sha256,
      verified: result.verified,
    });
  } else {
    saveInstalledAgent({
      ...base,
      distribution: chosen.kind,
      command: chosen.kind,
      args:
        chosen.kind === "npx"
          ? ["-y", chosen.pkg.package, ...chosen.pkg.args]
          : [chosen.pkg.package, ...chosen.pkg.args],
      env: chosen.pkg.env,
      sha256: null,
      verified: false,
    });
  }
  if (
    previous?.distribution === "binary" &&
    previous.version !== agent.version
  ) {
    removeInstall(agent.id, previous.version);
  }
}

function fail(action: Action, distribution: ChosenDistribution["kind"]): void {
  capture("runner_registry_acted", { action, success: false, distribution });
}

function changed(id: string): void {
  const runnerId = registryRunnerId(id);
  syncCustomRunners();
  forgetRunnerAvailability(runnerId);
  emitHostEvent("llm:runners_changed", { runnerId });
}

async function defaultHasCommand(bin: string): Promise<boolean> {
  return (await resolveBinary(bin)) !== null;
}
