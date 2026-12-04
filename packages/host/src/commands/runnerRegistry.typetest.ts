import type { Equal, Expect } from "./typeEquality";
import type { RegistryDistributionKind } from "../services/llm/acpRegistry/schema";
import type { RunnerRegistryDistribution } from "@argus/remote-protocol";

export type RunnerRegistryChecks = [
  Expect<Equal<RunnerRegistryDistribution, RegistryDistributionKind>>,
];
