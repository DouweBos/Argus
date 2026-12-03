/**
 * `argus-agentd` — keeps agents running while the host restarts, updates or
 * crashes. The host starts it detached; it quits on its own once it has no
 * agents and no host. See `services/agentd/daemon.ts`.
 */

import { AgentDaemon } from "@argus/agent-runner/daemon";

// The socket, records and logs are the owner's alone.
process.umask(0o077);

const home = process.env.ARGUS_HOME;
if (!home) {
  process.stderr.write("argus-agentd: ARGUS_HOME is not set\n");
  process.exit(2);
}

function log(line: string): void {
  process.stdout.write(`${new Date().toISOString()} ${line}\n`);
}

const daemon = new AgentDaemon({
  home,
  version: process.env.ARGUS_VERSION ?? "dev",
  log,
  onStopped: () => process.exit(0),
});

// The host going away must not take us with it.
process.on("SIGHUP", () => undefined);
process.on("SIGPIPE", () => undefined);
process.on("SIGTERM", () => daemon.stop());

daemon.start().catch((e: unknown) => {
  log(`not starting: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
