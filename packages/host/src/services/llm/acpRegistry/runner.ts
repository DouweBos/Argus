import type { InstalledRegistryAgent } from "./store";
import { CustomAcpRunner } from "../runners/acp/custom";
import { registryRunnerId } from "./store";

class RegistryAcpRunner extends CustomAcpRunner {
  readonly iconSvg?: string;

  constructor(agent: InstalledRegistryAgent) {
    super(
      {
        id: registryRunnerId(agent.registryId),
        displayName: agent.name,
        baseRunnerId: "acp",
        env: agent.env,
        models: [],
        defaultModel: null,
      },
      {
        command: agent.command,
        args: agent.args,
        installHint: installHint(agent),
        loginHint: `Sign in to ${agent.name} in a terminal first.`,
      },
    );
    this.iconSvg = agent.iconSvg ?? undefined;
  }
}

/** A registry agent as a runner: the custom ACP runner, started with the registry's command. */
export function registryAcpRunner(
  agent: InstalledRegistryAgent,
): CustomAcpRunner {
  return new RegistryAcpRunner(agent);
}

function installHint(agent: InstalledRegistryAgent): string {
  switch (agent.distribution) {
    case "npx":
      return "Install Node.js so `npx` is on your PATH.";
    case "uvx":
      return "Install uv so `uvx` is on your PATH.";
    case "binary":
      return "Remove it and add it again from the ACP Registry in Settings.";
  }
}
