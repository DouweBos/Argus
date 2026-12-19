/**
 * Which connectors a run needs (its follows, the services its playbook names)
 * and, from the run agent's live MCP status, which of those it can't reach —
 * so the report says so instead of reading silence as "nothing new".
 */

import type { Automation } from "./models";
import type { RemoteMcpServerStatus } from "@argus/remote-protocol";
import { appState } from "../../state";
import { refreshMcpStatus } from "../agent/mcpStatus";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { activeFollows } from "./followList";

/** Services a playbook may name; matched against MCP server names. */
const SERVICES = {
  figma: "Figma",
  jira: "Jira",
  linear: "Linear",
  notion: "Notion",
  sentry: "Sentry",
  slack: "Slack",
} as const;
type Service = keyof typeof SERVICES;

function isService(name: string): name is Service {
  return name in SERVICES;
}

export function neededConnectors(automation: Automation): string[] {
  const needed = new Set<string>();
  for (const follow of activeFollows(automation)) {
    if (follow.kind.startsWith("slack_") || follow.feature_terms.length > 0) {
      needed.add("slack");
    }
    if (follow.kind.startsWith("linear_")) {
      needed.add("linear");
    }
  }
  const text = `${automation.playbook}\n${automation.extra_instructions ?? ""}`;
  for (const service of Object.keys(SERVICES)) {
    if (new RegExp(`\\b${service}\\b`, "i").test(text)) {
      needed.add(service);
    }
  }

  return [...needed].sort();
}

function serversFor(
  service: string,
  servers: RemoteMcpServerStatus[],
): RemoteMcpServerStatus[] {
  return servers.filter((s) => s.name.toLowerCase().includes(service));
}

/** Whether a connected server for `service` is among `servers`. */
export function connectorConnected(
  service: string,
  servers: RemoteMcpServerStatus[],
): boolean {
  return serversFor(service, servers).some((s) => s.status === "connected");
}

/** Still connecting: worth waiting a moment for before writing the prompt. */
export function connectorPending(
  needed: string[],
  servers: RemoteMcpServerStatus[],
): boolean {
  return needed.some(
    (service) =>
      !connectorConnected(service, servers) &&
      serversFor(service, servers).some((s) => s.status === "pending"),
  );
}

/** The prompt section naming unreachable connectors; empty when all are there or the status is unknown. */
export function connectorSection(
  needed: string[],
  servers: RemoteMcpServerStatus[] | null,
): string[] {
  if (!servers) {
    return [];
  }
  const missing = needed.flatMap((service) => {
    if (connectorConnected(service, servers)) {
      return [];
    }
    const label = isService(service) ? SERVICES[service] : service;
    const found = serversFor(service, servers);

    return [
      found.length > 0
        ? `- ${label}: ${found.map((s) => `\`${s.name}\` is ${s.status}`).join(", ")}`
        : `- ${label}: no MCP server or claude.ai connector is set up for this run's Claude account`,
    ];
  });
  if (missing.length === 0) {
    return [];
  }

  return [
    "",
    "## Connectors",
    "",
    "This run needs these connectors, but they are not connected for its Claude account, so their tools are missing:",
    "",
    ...missing,
    "",
    "Say so in the report, one line per connector, and that what they would have shown was not checked. Never report it as nothing new.",
  ];
}

const PENDING_WAIT_MS = 10_000;
const PENDING_POLL_MS = 1_000;

/** The run agent's MCP servers, waiting briefly for needed ones still connecting; null when the runner can't say. */
export async function runMcpServers(
  agentId: string,
  needed: string[],
): Promise<RemoteMcpServerStatus[] | null> {
  if (needed.length === 0) {
    return null;
  }
  const deadline = Date.now() + PENDING_WAIT_MS;
  for (;;) {
    const agent = appState.agents.get(agentId);
    if (!agent) {
      return null;
    }
    const servers = await refreshMcpStatus(agent).catch(() => null);
    if (
      !servers ||
      !connectorPending(needed, servers) ||
      Date.now() >= deadline
    ) {
      return servers;
    }
    await new Promise((r) => setTimeout(r, PENDING_POLL_MS));
  }
}

/** One event per needed connector the run can't reach. */
export function captureMissingConnectors(
  needed: string[],
  servers: RemoteMcpServerStatus[] | null,
): void {
  if (!servers) {
    return;
  }
  for (const service of needed) {
    if (connectorConnected(service, servers)) {
      continue;
    }
    const status = serversFor(service, servers)[0]?.status;
    telemetryCapture("automation_connector_missing", {
      connector: isService(service) ? service : "other",
      state: missingState(status),
    });
  }
}

function missingState(
  status: string | undefined,
): "failed" | "needs_auth" | "not_set_up" | "other" {
  if (status === undefined) {
    return "not_set_up";
  }
  if (status === "needs-auth") {
    return "needs_auth";
  }

  return status === "failed" ? "failed" : "other";
}
