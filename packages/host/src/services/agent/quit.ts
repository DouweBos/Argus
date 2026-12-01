import { createLogger } from "@argus/host/logger";
import { appState } from "../../state";
import { disconnectAgentd, isDurable } from "../agentd/connection";
import { loadAppSettings } from "../appSettings/store";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { stopAgent } from "./agentService";
import { countBucket } from "./reattach";
import { clearSpares } from "./spares";

const log = createLogger("agent:quit");

type QuitSource = "dialog" | "setting" | "update";

let decided: boolean | null = null;

function runningCount(): number {
  return [...appState.agents.values()].filter((a) => a.status === "running")
    .length;
}

/** The app is about to stop the host and has settled what its agents do. */
export function prepareQuit(stopAgents: boolean, source: QuitSource): void {
  decided = stopAgents;
  noteChoice(stopAgents, source);
}

function noteChoice(stopAgents: boolean, source: QuitSource): void {
  const running = runningCount();
  if (running > 0) {
    telemetryCapture("agents_quit_choice", {
      choice: stopAgents ? "stop" : "keep",
      source,
      running_bucket: countBucket(running),
    });
  }
}

/**
 * Whether this shutdown stops the agents. An app that didn't say (it crashed,
 * is updating, or something else signalled us) keeps them; a headless host
 * follows the setting, keeping them when it says ask, since it can't.
 */
export function quitStopsAgents(supervised: boolean): boolean {
  if (decided !== null) {
    return decided;
  }
  if (supervised) {
    return false;
  }
  const stop = loadAppSettings().quit_with_agents_running === "stop";
  noteChoice(stop, "setting");

  return stop;
}

/** Test seam. */
export function resetQuitDecision(): void {
  decided = null;
}

/**
 * Stop every running agent before the host quits, each bounded by a short
 * timeout so one stuck agent can't hang the quit. Failures are logged and
 * ignored — quitting proceeds either way.
 */
export async function stopAgentsForQuit(timeoutMs = 1500): Promise<void> {
  const running = [...appState.agents]
    .filter(([, agent]) => agent.status === "running")
    .map(([id]) => id);
  log.info(`stopping ${running.length} running agents before quit`);

  await Promise.allSettled(
    running.map(async (id) => {
      try {
        await Promise.race([
          stopAgent(id),
          new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
        ]);
      } catch (err) {
        log.error(`stopAgent(${id}) threw during quit:`, err);
      }
    }),
  );
}

/**
 * Leave the agents the daemon holds running for the next host, and stop the
 * rest: spares, and runners nothing could take back.
 */
export async function releaseAgentsForQuit(): Promise<void> {
  clearSpares();
  const kept: string[] = [];
  const doomed = [...appState.agents.values()].filter((agent) => {
    const keep =
      !agent.paused &&
      isDurable(agent.agentId) &&
      agent.runner.attach !== undefined;
    if (keep) {
      kept.push(agent.agentId);
    }

    return !keep;
  });
  log.info(
    `leaving ${kept.length} agent(s) running, stopping ${doomed.length}`,
  );
  await Promise.allSettled(doomed.map((agent) => agent.handle.kill()));
  disconnectAgentd();
  appState.agents.clear();
}
