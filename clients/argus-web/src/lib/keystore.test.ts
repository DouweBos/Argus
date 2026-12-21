import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearIdentity,
  freshKeypair,
  loadIdentity,
  saveIdentity,
  setWrapKeyStore,
  type DeviceIdentity,
} from "./keystore";

const KEY = "argus.device";

function memoryStorage() {
  const items = new Map<string, string>();

  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
}

function identity(): DeviceIdentity {
  const { privB64, pubB64 } = freshKeypair();

  return {
    deviceId: "dev-1",
    devPrivB64: privB64,
    devPubB64: pubB64,
    desktopPubB64: "host",
    url: "ws://127.0.0.1:1",
    capabilities: ["monitor"],
    name: "Mac browser",
  };
}

describe("the web client's stored device key", () => {
  let wrap: CryptoKey;

  beforeEach(async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    wrap = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    setWrapKeyStore({ key: async () => wrap });
  });

  afterEach(() => {
    setWrapKeyStore(null);
    vi.unstubAllGlobals();
  });

  it("never writes the private key in the clear", async () => {
    const id = identity();
    await saveIdentity(id);

    expect(localStorage.getItem(KEY)).not.toContain(id.devPrivB64);
    await expect(loadIdentity()).resolves.toEqual(id);
  });

  it("seals a key an older build stored in the clear", async () => {
    const id = identity();
    localStorage.setItem(KEY, JSON.stringify(id));

    await expect(loadIdentity()).resolves.toEqual(id);
    expect(localStorage.getItem(KEY)).not.toContain(id.devPrivB64);
    await expect(loadIdentity()).resolves.toEqual(id);
  });

  it("can't be unsealed without the wrapping key", async () => {
    await saveIdentity(identity());
    const other = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    setWrapKeyStore({ key: async () => other });

    await expect(loadIdentity()).resolves.toBeNull();
  });

  it("stays cleared when a save was still in flight", async () => {
    const saving = saveIdentity(identity());
    clearIdentity();
    await saving;
    await new Promise((r) => setTimeout(r, 0));

    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
