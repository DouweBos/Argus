/**
 * Methods that act on the host, or probe it, are not for monitor-only devices
 * or huddle guests, whatever they ask.
 */

import type { GatewayContext } from "./capabilities";
import type { Capability, GrantScope } from "@argus/remote-protocol";
import { describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));

const { dispatch } = await import("./capabilities");

function makeCtx(
  capabilities: Capability[],
  scope?: GrantScope,
): GatewayContext {
  return {
    device: {
      device_id: "dev-1",
      label: "Phone",
      dev_static_pub: "",
      capabilities,
      created_at: 0,
      last_seen: null,
    },
    connectionId: "conn-1",
    outstandingPermissions: new Set(),
    ...(scope ? { scope } : {}),
  };
}

const GUEST: GrantScope = { agent_ids: ["a1"], device_keys: [] };

describe("account.request_link", () => {
  it("needs control", async () => {
    await expect(
      dispatch("account.request_link", {}, makeCtx(["monitor"])),
    ).rejects.toMatchObject({ code: "capability_denied" });
  });

  it("is denied to a huddle guest", async () => {
    await expect(
      dispatch(
        "account.request_link",
        {},
        makeCtx(["monitor", "control"], GUEST),
      ),
    ).rejects.toMatchObject({ code: "capability_denied" });
  });
});

describe("projects.clone_preview", () => {
  it("needs control, since it tells whether a path exists", async () => {
    await expect(
      dispatch(
        "projects.clone_preview",
        { input: { url: "a/b", parent_dir: "/etc" } },
        makeCtx(["monitor"]),
      ),
    ).rejects.toMatchObject({ code: "capability_denied" });
  });
});

describe("device.register_push", () => {
  it("refuses a Web Push endpoint on the host's own network", async () => {
    await expect(
      dispatch(
        "device.register_push",
        {
          service: "webpush",
          token: "https://169.254.169.254/latest",
          keys: { p256dh: "x", auth: "y" },
        },
        makeCtx(["monitor"]),
      ),
    ).rejects.toMatchObject({ code: "bad_request" });
  });
});
