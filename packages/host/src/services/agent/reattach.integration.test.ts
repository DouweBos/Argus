/**
 * A host dies mid-turn with a permission prompt open, and a new one takes the
 * agent back: the real agent daemon, the real Claude Code runner and a fake
 * `claude` on PATH. Each line of the turn ends up in the chat exactly once,
 * and the prompt that went unanswered is answered by the second host.
 */

import type { Session } from "../session/models";
import type { ConversationMessage } from "@argus/conversation/types";
import * as esbuild from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FAKE_CLAUDE } from "./reattach.fixture";

const here = path.dirname(fileURLToPath(import.meta.url));

async function until(check: () => boolean, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error("timed out");
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** One host's worth of modules: `vi.resetModules` between them is a restart. */
async function bootHost(session: Session) {
  vi.resetModules();
  const platform = await import("../../platform");
  platform.setHostPlatform(platform.nodeHostPlatform());
  const { appState } = await import("../../state");
  appState.sessions.set(session.id, session);
  const agentService = await import("./agentService");
  const hostDriver = await import("./conversation/hostDriver");
  const folded = await import("./conversation/folded");
  const live = await import("@argus/conversation/live");
  const actions = await import("./conversation/actions");
  const connection = await import("@argus/agent-runner/agentd/connection");
  const reattach = await import("./reattach");
  hostDriver.startHostConversations();

  const parts = (agentId: string): string[] =>
    (live.liveConversation(agentId)?.messages ?? []).flatMap(
      (m: ConversationMessage) => (m.role === "assistant" ? m.textBlocks : []),
    );

  return {
    appState,
    agentService,
    folded,
    actions,
    connection,
    reattach,
    hostDriver,
    parts,
  };
}

// The fake `claude` is a shebang script, which Windows cannot exec.
describe.skipIf(process.platform === "win32")(
  "agents survive a host restart",
  () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agr-"));
    const home = path.join(root, "h");
    const bin = path.join(root, "bin");
    const repo = path.join(root, "repo");
    let daemonPid: number | null = null;

    beforeAll(async () => {
      fs.mkdirSync(home);
      fs.mkdirSync(bin);
      fs.mkdirSync(repo);
      const claude = path.join(bin, "claude");
      fs.writeFileSync(claude, FAKE_CLAUDE);
      fs.chmodSync(claude, 0o755);
      const entry = path.join(root, "argus-agentd.js");
      await esbuild.build({
        entryPoints: [path.join(here, "../../bin/argus-agentd.ts")],
        outfile: entry,
        bundle: true,
        platform: "node",
        format: "cjs",
        logLevel: "silent",
      });
      vi.stubEnv("ARGUS_HOME", home);
      vi.stubEnv("ARGUS_AGENTD_ENTRY", entry);
      vi.stubEnv("PATH", [bin, process.env.PATH ?? ""].join(path.delimiter));
    });

    afterAll(() => {
      vi.unstubAllEnvs();
      if (daemonPid) {
        try {
          process.kill(daemonPid, "SIGTERM");
        } catch {
          // Already gone.
        }
      }
    });

    it("finishes the turn under the next host, every line once", async () => {
      const session = {
        id: "s1",
        path: repo,
        repo_root: repo,
        kind: "worktree",
        branch: "b",
        status: "ready",
        runner_id: "claude-code",
      } as unknown as Session;

      // --- The first host starts the agent and goes down mid-turn. ---
      const first = await bootHost(session);
      const client = await first.connection.connectAgentd();
      expect(client).not.toBeNull();
      daemonPid = client!.hello!.pid;
      const info = await first.agentService.launchAgent({ sessionId: "s1" });
      const agentId = info.agent_id;
      await first.actions.submitAgentMessage(agentId, { text: "go" });
      await until(
        () =>
          first.appState.agentPendingPermissions.get(agentId)?.has("tu-1") ===
          true,
      );
      expect(first.parts(agentId)).toEqual(["part 1", "part 2"]);
      // The periodic save, then the host is gone without stopping anything.
      first.folded.save(agentId);
      first.connection.disconnectAgentd();

      // --- The second host takes it back. ---
      await new Promise((r) => setTimeout(r, 600));
      const second = await bootHost(session);
      const summary = await second.reattach.startAgentReattach();
      expect(summary).toEqual({ reattached: 1, dead: 0, stopped: 0 });
      const agent = second.appState.agents.get(agentId);
      expect(agent?.status).not.toBe("idle");

      // What came out while nobody was connected is folded in once.
      await until(() => second.parts(agentId).includes("part 2b"));
      // The prompt that went out to the dead host is open again here.
      await until(
        () =>
          second.appState.agentPendingPermissions.get(agentId)?.has("tu-1") ===
          true,
      );
      second.agentService.respondToPermission(agentId, "tu-1", "allow");

      await until(() => second.appState.agents.get(agentId)?.status === "idle");
      await until(() => second.parts(agentId).includes("part 4"));
      expect(second.parts(agentId)).toEqual([
        "part 1",
        "part 2",
        "part 2b",
        "part 3",
        "part 4",
      ]);
      await second.agentService.stopAgent(agentId);
      second.connection.disconnectAgentd();
    }, 30_000);
  },
);
