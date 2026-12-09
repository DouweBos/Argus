import { defineTypedCommand } from "../services/command/registry";
import {
  addRegistryAgent,
  listRegistry,
  removeRegistryAgent,
  updateRegistryAgent,
} from "../services/llm/acpRegistry/service";
import { setAgentRunner } from "../services/llm/agentRunner";
import { CUSTOM_RUNNER_PRESETS } from "../services/llm/customRunners/presets";
import { listCustomRunners } from "../services/llm/customRunners/store";
import {
  deleteCustomRunnerAndSync,
  describeRunners,
  saveCustomRunnerAndSync,
} from "../services/llm/registry";
import { checkRunnerAccounts } from "../services/llm/runnerAccounts";
import { startRunnerSetup } from "../services/llm/runnerSetup";
import {
  checkRunnerUpdates,
  dismissAllRunnerUpdates,
  dismissRunnerUpdate,
  runnerUpdatesState,
  startRunnerUpdate,
} from "../services/runnerUpdates/service";

export function registerLlmCommands(): void {
  defineTypedCommand("llm_list_runners", () => describeRunners());
  defineTypedCommand("set_agent_runner", async (p) => {
    await setAgentRunner(p.agentId, p.runnerId);

    return null;
  });
  defineTypedCommand("llm_runner_setup", (p) =>
    startRunnerSetup(p.runnerId, p.step, p.source),
  );
  defineTypedCommand("llm_runner_accounts", (p) => checkRunnerAccounts(p));
  defineTypedCommand("list_runner_updates", (p) =>
    p.refresh ? checkRunnerUpdates() : runnerUpdatesState(),
  );
  defineTypedCommand("update_runner", (p) => startRunnerUpdate(p.runnerId));
  defineTypedCommand("dismiss_runner_update", (p) =>
    p.runnerId ? dismissRunnerUpdate(p.runnerId) : dismissAllRunnerUpdates(),
  );
  defineTypedCommand("llm_list_custom_runners", () => listCustomRunners());
  defineTypedCommand(
    "llm_list_custom_runner_presets",
    () => CUSTOM_RUNNER_PRESETS,
  );
  defineTypedCommand("llm_save_custom_runner", (p) =>
    saveCustomRunnerAndSync(p.runner),
  );
  defineTypedCommand("llm_delete_custom_runner", (p) =>
    deleteCustomRunnerAndSync(p.id),
  );
  defineTypedCommand("runner_registry_list", (p) =>
    listRegistry({ refresh: p.refresh }),
  );
  defineTypedCommand("runner_registry_add", (p) => addRegistryAgent(p.id));
  defineTypedCommand("runner_registry_update", (p) =>
    updateRegistryAgent(p.id),
  );
  defineTypedCommand("runner_registry_remove", (p) =>
    removeRegistryAgent(p.id),
  );
}
