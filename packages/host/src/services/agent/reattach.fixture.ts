/**
 * A stand-in for the Claude Code CLI in stream-json mode, run as `claude` by
 * the reattach test. One turn: two parts, a Bash permission prompt, one more
 * part while it waits, then two parts after the answer and the result.
 */
export const FAKE_CLAUDE = `#!/usr/bin/env node
const readline = require("node:readline");

const out = (event) => process.stdout.write(\`\${JSON.stringify(event)}\\n\`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const part = (n) =>
  out({
    type: "assistant",
    message: {
      id: \`msg-\${n}\`,
      role: "assistant",
      content: [{ type: "text", text: \`part \${n}\` }],
    },
  });

let answered = null;
const waitForAnswer = new Promise((resolve) => (answered = resolve));

async function turn() {
  out({ type: "system", subtype: "session_state_changed", state: "running" });
  out({
    type: "system",
    subtype: "init",
    session_id: "conv-1",
    model: "fake",
    tools: [],
  });
  part(1);
  await sleep(100);
  part(2);
  out({
    type: "assistant",
    message: {
      id: "msg-tool",
      role: "assistant",
      content: [
        {
          type: "tool_use",
          id: "tu-1",
          name: "Bash",
          input: { command: "ls" },
        },
      ],
    },
  });
  out({
    type: "control_request",
    request_id: "perm-1",
    request: {
      subtype: "can_use_tool",
      tool_name: "Bash",
      tool_use_id: "tu-1",
      input: { command: "ls" },
    },
  });
  // Lands while no host is connected.
  await sleep(400);
  part("2b");
  await waitForAnswer;
  part(3);
  await sleep(50);
  part(4);
  out({
    type: "result",
    subtype: "success",
    is_error: false,
    duration_ms: 10,
    result: "done",
    total_cost_usd: 0,
  });
  out({ type: "system", subtype: "session_state_changed", state: "idle" });
}

readline
  .createInterface({ input: process.stdin })
  .on("line", (line) => {
    const msg = JSON.parse(line);
    if (
      msg.type === "control_request" &&
      msg.request.subtype === "initialize"
    ) {
      out({
        type: "control_response",
        response: {
          subtype: "success",
          request_id: msg.request_id,
          response: { commands: [], models: [], agents: [] },
        },
      });
    } else if (msg.type === "control_request") {
      out({
        type: "control_response",
        response: {
          subtype: "success",
          request_id: msg.request_id,
          response: {},
        },
      });
    } else if (msg.type === "control_response") {
      if (msg.response.request_id === "perm-1") {
        answered();
      }
    } else if (msg.type === "user") {
      turn();
    }
  })
  .on("close", () => process.exit(0));
`;
