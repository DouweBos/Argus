import type { RemoteMethod } from "@argus/remote-protocol";
import { METHOD_SCOPE, REMOTE_METHODS } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";

const tierForMethod = (method: RemoteMethod) => REMOTE_METHODS[method];

const READS = [
  "actions.workflows",
  "actions.runs",
  "actions.run",
  "actions.run_card",
  "actions.checks_card",
  "actions.jobs",
  "actions.annotations",
  "actions.job_log",
  "actions.artifacts",
  "actions.artifact_download",
  "actions.dispatch_form",
  "actions.workflow_file",
] as const satisfies readonly RemoteMethod[];
const WRITES = [
  "actions.rerun",
  "actions.cancel",
  "actions.dispatch",
] as const satisfies readonly RemoteMethod[];

describe("github actions over the wire", () => {
  it("reads at monitor and acts at control", () => {
    for (const method of READS) {
      expect(tierForMethod(method)).toBe("monitor");
    }
    for (const method of WRITES) {
      expect(tierForMethod(method)).toBe("control");
    }
  });

  it("is denied to a scoped grant", () => {
    for (const method of [...READS, ...WRITES]) {
      expect(METHOD_SCOPE[method].kind).toBe("denied");
    }
  });
});
