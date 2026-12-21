/**
 * Device identity storage for the web client — `localStorage`, with the Noise
 * static private key sealed by a non-extractable AES-GCM key kept in
 * IndexedDB, so the stored string alone doesn't yield the key.
 *
 * Unlike the native app there's no hardware-backed store in a browser, and the
 * Noise DH needs the raw key bytes, so this is wrapping, not isolation. This
 * browser is its own paired, revocable device; its scope is whatever the
 * desktop granted. A plain-http page has no WebCrypto, so there the key stays
 * as it always was.
 */

import {
  fromBase64,
  generateKeypair,
  toBase64,
  type HostCredentials,
  type NoiseKeypair,
  type PairingResult,
  type Transport,
} from "@argus/remote-client";
import { wsOrigin } from "./origin";

const KEY = "argus.device";

export interface DeviceIdentity {
  deviceId: string;
  devPrivB64: string;
  devPubB64: string;
  desktopPubB64: string;
  url: string;
  capabilities: string[];
  /** Client-chosen display name, shown in the desktop's paired-device list. */
  name: string;
  /** Set when this is an account computer opened from the hosted client. */
  account?: AccountHostLink;
}

/**
 * An account computer the hosted client dials: over its own `wss://` route,
 * with this browser's account key. Never written to `localStorage`.
 */
export interface AccountHostLink {
  hostId: string;
  hostName: string;
  credentials: HostCredentials;
  /** Runs once the channel is up (hands the host newer account entries). */
  onReady: (transport: Transport) => void;
  /** Back to the account's computer list. */
  leave: () => void;
}

/** Best-effort friendly default name from the browser's platform hints. */
export function defaultDeviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) {
    return "iPhone";
  }
  if (/iPad/.test(ua)) {
    return "iPad";
  }
  if (/Android/.test(ua)) {
    return "Android device";
  }
  if (/Macintosh|Mac OS X/.test(ua)) {
    return "Mac browser";
  }
  if (/Windows/.test(ua)) {
    return "Windows browser";
  }

  return "Web browser";
}

/** What `localStorage` holds: the identity with its private key sealed. */
type StoredIdentity = Omit<DeviceIdentity, "devPrivB64"> & {
  devPrivB64?: string;
  /** base64(iv ‖ AES-GCM ciphertext) of `devPrivB64`. */
  devPrivSealed?: string;
};

/** Hands out the wrapping key, creating it on first use. */
export interface WrapKeyStore {
  key: () => Promise<CryptoKey>;
}

const WRAP_DB = "argus-device";
const WRAP_STORE = "keys";
const WRAP_ID = "wrap";

function idb<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexeddb"));
  });
}

export function indexedDbWrapKeyStore(
  factory: IDBFactory = indexedDB,
): WrapKeyStore {
  let cached: Promise<CryptoKey> | null = null;
  const load = async (): Promise<CryptoKey> => {
    const open = factory.open(WRAP_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(WRAP_STORE);
    const db = await idb(open);
    const found = (await idb(
      db.transaction(WRAP_STORE, "readonly").objectStore(WRAP_STORE).get(WRAP_ID),
    )) as CryptoKey | undefined;
    if (found) {
      return found;
    }
    const fresh = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    // Another tab may have stored one meanwhile; `add` keeps theirs.
    const store = db.transaction(WRAP_STORE, "readwrite").objectStore(WRAP_STORE);
    await idb(store.add(fresh, WRAP_ID)).catch(() => undefined);

    return (await idb(
      db.transaction(WRAP_STORE, "readonly").objectStore(WRAP_STORE).get(WRAP_ID),
    )) as CryptoKey;
  };

  return {
    key: () => {
      cached ??= load().catch((e: unknown) => {
        cached = null;
        throw e;
      });

      return cached;
    },
  };
}

let wrapKeys: WrapKeyStore | null = null;

/** Tests swap in a store that needs no IndexedDB. */
export function setWrapKeyStore(store: WrapKeyStore | null): void {
  wrapKeys = store;
}

function sealer(): WrapKeyStore | null {
  if (!globalThis.crypto?.subtle) {
    return null;
  }
  if (!wrapKeys && typeof indexedDB !== "undefined") {
    wrapKeys = indexedDbWrapKeyStore();
  }

  return wrapKeys;
}

async function seal(store: WrapKeyStore, privB64: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await store.key(),
      fromBase64(privB64),
    ),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);

  return toBase64(out);
}

async function unseal(store: WrapKeyStore, sealed: string): Promise<string> {
  const bytes = fromBase64(sealed);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes.slice(0, 12) },
    await store.key(),
    bytes.slice(12),
  );

  return toBase64(new Uint8Array(plain));
}

/** Whether a paired identity is stored, without unsealing it. */
export function hasIdentity(): boolean {
  return localStorage.getItem(KEY) !== null;
}

/**
 * The stored identity, unsealed. A key stored in the clear by an older build
 * is sealed on the way through. Null when the wrapping key is gone (site data
 * partly cleared): this browser pairs again.
 */
export async function loadIdentity(): Promise<DeviceIdentity | null> {
  const raw = localStorage.getItem(KEY);
  if (!raw) {
    return null;
  }
  const { devPrivSealed, devPrivB64, ...rest } = JSON.parse(raw) as StoredIdentity;
  const store = sealer();
  if (devPrivSealed !== undefined) {
    if (!store) {
      return null;
    }
    try {
      return { ...rest, devPrivB64: await unseal(store, devPrivSealed) };
    } catch {
      return null;
    }
  }
  if (devPrivB64 === undefined) {
    return null;
  }
  const identity: DeviceIdentity = { ...rest, devPrivB64 };
  if (store) {
    await saveIdentity(identity);
  }

  return identity;
}

/** Writes in call order, so a rename can't land under an older pairing. */
let writes: Promise<void> = Promise.resolve();

export function saveIdentity(identity: DeviceIdentity): Promise<void> {
  const next = writes.then(async () => {
    const { devPrivB64, ...rest } = identity;
    const store = sealer();
    let stored: StoredIdentity = identity;
    if (store) {
      try {
        stored = { ...rest, devPrivSealed: await seal(store, devPrivB64) };
      } catch {
        // No IndexedDB here (private mode in some browsers): as before.
      }
    }
    localStorage.setItem(KEY, JSON.stringify(stored));
  });
  writes = next.catch(() => undefined);

  return next;
}

export function clearIdentity(): void {
  localStorage.removeItem(KEY);
  // A save still in flight must not bring it back.
  writes = writes.then(() => localStorage.removeItem(KEY));
}

export function freshKeypair(): {
  keypair: NoiseKeypair;
  privB64: string;
  pubB64: string;
} {
  const keypair = generateKeypair();

  return {
    keypair,
    privB64: toBase64(keypair.priv),
    pubB64: toBase64(keypair.pub),
  };
}

export function keypairFromIdentity(id: DeviceIdentity): NoiseKeypair {
  return { priv: fromBase64(id.devPrivB64), pub: fromBase64(id.devPubB64) };
}

/** Turn a completed pairing into the identity this browser persists. */
export function identityFromPairing(result: PairingResult): DeviceIdentity {
  return {
    deviceId: result.deviceId,
    devPrivB64: result.devPrivB64,
    devPubB64: result.devPubB64,
    desktopPubB64: result.hostPubB64,
    url: result.url,
    capabilities: result.capabilities,
    name: defaultDeviceName(),
  };
}

/**
 * Credentials for the shared transport. A paired host is always dialled on
 * our own origin; an account computer on the route it published.
 */
export function credentialsFor(id: DeviceIdentity): HostCredentials {
  if (id.account) {
    return id.account.credentials;
  }

  return {
    url: wsOrigin(),
    devPrivB64: id.devPrivB64,
    devPubB64: id.devPubB64,
    hostPubB64: id.desktopPubB64,
  };
}
