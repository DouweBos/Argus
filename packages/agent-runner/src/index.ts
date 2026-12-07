// Runner-agnostic contract and the process plumbing every runner shares.
export * from "./types";
export * from "./child";
export * from "./spawnChild";
export * from "./killChild";
export * from "./partialLines";
export * from "./rpc";

// The Claude Code runner.
export * from "./claudeCode/bin";
export * from "./claudeCode/runner";
// Its permission payloads repeat the control handler's, which are the ones exported.
export {
  ClaudeCodeHandle,
  type ClaudeCodeHandleEvent,
  type ClaudeCodeHandleInit,
} from "./claudeCode/handle";
export * from "./claudeCode/controlHandler";
export * from "./claudeCode/oneShot";
export * from "./claudeCode/permissionModes";
export * from "./claudeCode/protocol";
export * from "./claudeCode/mcpStatus";
export * from "./claudeCode/family";
export * from "./claudeCode/transcriptFork";
export * from "./claudeCode/truncateClaudeJsonl";
export * from "./claudeCode/turnCost";
export * from "./claudeCode/allowRules";

// The agent daemon: keeps agent processes alive across host restarts.
export * from "./agentd/connection";
export { AgentDaemon } from "./agentd/daemon";
export type {
  AgentRecord,
  AttachResult,
  StreamProtocol,
} from "./agentd/protocol";
