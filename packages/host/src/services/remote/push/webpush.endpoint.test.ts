/**
 * A device hands the host its Web Push endpoint, and the host POSTs to it. It
 * must not be a way to make the host request something on its own network.
 */

import { EMPTY_PUSH_CONFIG } from "@argus/account/deviceStore";
import { createECDH } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateVapidKeys, sendWebPush } from "./webpush";

const vapid = generateVapidKeys();
const config = {
  ...EMPTY_PUSH_CONFIG,
  vapid_public: vapid.publicKey,
  vapid_private_pem: vapid.privatePem,
};

function subscription(endpoint: string) {
  const ecdh = createECDH("prime256v1");

  return {
    endpoint,
    p256dh: ecdh.generateKeys().toString("base64url"),
    auth: Buffer.from("0123456789abcdef").toString("base64url"),
  };
}

const payload = { title: "t", body: "b", collapseId: "c", data: {} };

describe("web push endpoints", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    "http://updates.push.services.mozilla.com/wpush/v2/x",
    "https://localhost/x",
    "https://app.localhost/x",
    "https://127.0.0.1/x",
    "https://10.0.0.5/x",
    "https://172.20.1.1/x",
    "https://192.168.1.1/x",
    "https://169.254.169.254/latest/meta-data",
    "https://100.100.100.100/x",
    "https://0.0.0.0/x",
    "https://[::1]/x",
    "https://[fd00::1]/x",
    "https://[fe80::1]/x",
    "https://[::ffff:127.0.0.1]/x",
    "https://2130706433/x",
  ])("never fetches %s", async (endpoint) => {
    const fetch = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetch);

    const out = await sendWebPush(config, subscription(endpoint), payload, 0);

    expect(out.ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("posts to a public push service without following redirects", async () => {
    const fetch = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(null, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetch);

    const out = await sendWebPush(
      config,
      subscription("https://fcm.googleapis.com/fcm/send/abc"),
      payload,
      Date.now(),
    );

    expect(out.ok).toBe(true);
    expect(fetch.mock.calls[0][1].redirect).toBe("error");
  });
});
