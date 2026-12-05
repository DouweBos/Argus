/**
 * Android's SDK tools on a machine: this Mac, or a device host over SSH. Every
 * adb call, emulator launch and forwarded socket goes through the machine, so
 * listing, capture and input are the same code either way.
 */

import {
  type ChildProcessWithoutNullStreams,
  execFile,
} from "node:child_process";
import type { Duplex } from "node:stream";
import { promisify } from "node:util";
import { type DeviceMachine, localMachine } from "./machine";

const execFileAsync = promisify(execFile);

export interface AndroidTools {
  adb: string;
  /** Null when the SDK has no emulator package. */
  emulator: string | null;
}

/**
 * Finds adb and the emulator in a non-interactive shell, where PATH is short
 * and the user's profile hasn't set ANDROID_HOME. Fixed text, no user input.
 */
export const FIND_ANDROID_TOOLS = [
  'pick() { for p in "$@"; do if [ -n "$p" ] && [ -x "$p" ]; then echo "$p"; return; fi; done; echo -; }',
  'pick "$ANDROID_HOME/platform-tools/adb" "$ANDROID_SDK_ROOT/platform-tools/adb" "$HOME/Library/Android/sdk/platform-tools/adb" "$HOME/Android/Sdk/platform-tools/adb" "$(command -v adb 2>/dev/null)" /opt/homebrew/bin/adb /usr/local/bin/adb /usr/bin/adb',
  'pick "$ANDROID_HOME/emulator/emulator" "$ANDROID_SDK_ROOT/emulator/emulator" "$HOME/Library/Android/sdk/emulator/emulator" "$HOME/Android/Sdk/emulator/emulator" "$(command -v emulator 2>/dev/null)"',
].join("\n");

/** Parse {@link FIND_ANDROID_TOOLS}' two lines; throws when there's no adb. */
export function parseAndroidTools(stdout: string): AndroidTools {
  const [adb = "-", emulator = "-"] = stdout
    .trim()
    .split("\n")
    .map((l) => l.trim());
  if (!adb.startsWith("/")) {
    throw "The Android SDK isn't installed on that machine (no adb found).";
  }

  return { adb, emulator: emulator.startsWith("/") ? emulator : null };
}

export class AndroidMachine {
  private tools: Promise<AndroidTools> | null = null;

  constructor(
    readonly machine: DeviceMachine,
    private readonly findLocal?: () => Promise<AndroidTools>,
  ) {}

  get remote(): boolean {
    return this.machine.hostId !== null;
  }

  /** The machine's adb and emulator, found once. A failure is retried next time. */
  sdk(): Promise<AndroidTools> {
    this.tools ??= (
      this.findLocal
        ? this.findLocal()
        : this.machine
            .exec("sh", ["-c", FIND_ANDROID_TOOLS], { timeoutMs: 15_000 })
            .then(({ stdout }) => parseAndroidTools(stdout))
    ).catch((e: unknown) => {
      this.tools = null;
      throw e;
    });

    return this.tools;
  }

  /** Run adb to completion; resolves with stdout. */
  async adb(args: string[], timeoutMs?: number): Promise<string> {
    const { adb } = await this.sdk();
    const { stdout } = await this.machine.exec(adb, args, { timeoutMs });

    return stdout;
  }

  /** A long-running adb (`adb shell app_process …`). */
  async spawnAdb(args: string[]): Promise<ChildProcessWithoutNullStreams> {
    const { adb } = await this.sdk();

    return this.machine.spawn(adb, args);
  }

  /** A byte stream to a loopback port on the machine (an `adb forward`). */
  connect(port: number): Duplex {
    return this.machine.connect(port);
  }

  /**
   * A PNG of the screen. Remote stdout comes back as text, so the bytes cross
   * SSH as base64.
   */
  async screencap(serial: string, timeoutMs: number): Promise<Buffer> {
    const { adb } = await this.sdk();
    if (!this.remote) {
      const { stdout } = await execFileAsync(
        adb,
        ["-s", serial, "exec-out", "screencap", "-p"],
        { encoding: "buffer", maxBuffer: 32 * 1024 * 1024, timeout: timeoutMs },
      );

      return stdout;
    }
    const { stdout } = await this.machine.exec(
      "sh",
      ["-c", '"$0" -s "$1" exec-out screencap -p | base64', adb, serial],
      { timeoutMs },
    );

    return Buffer.from(stdout.replace(/\s+/g, ""), "base64");
  }

  /** AVD names the machine can boot. */
  async listAvds(): Promise<string[]> {
    const { emulator } = await this.sdk();
    if (!emulator) {
      return [];
    }
    const { stdout } = await this.machine.exec(emulator, ["-list-avds"], {
      timeoutMs: 15_000,
    });

    return stdout
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("INFO"));
  }

  /**
   * Start an emulator detached from the SSH session. A device host's emulator
   * has no screen anyone is looking at, so it runs without a window.
   */
  async launchEmulator(avdName: string): Promise<void> {
    const { emulator } = await this.sdk();
    if (!emulator) {
      throw "The Android emulator isn't installed on that machine.";
    }
    await this.machine.exec(
      "sh",
      [
        "-c",
        'nohup "$0" "$@" >/dev/null 2>&1 </dev/null &',
        emulator,
        "-avd",
        avdName,
        "-no-window",
        "-no-audio",
        "-no-boot-anim",
        "-no-snapshot-load",
      ],
      { timeoutMs: 15_000 },
    );
  }
}

const byMachine = new WeakMap<DeviceMachine, AndroidMachine>();

/** One per machine, so its SDK lookup is cached. */
export function androidOn(machine: DeviceMachine): AndroidMachine {
  let found = byMachine.get(machine);
  if (!found) {
    found = new AndroidMachine(machine);
    byMachine.set(machine, found);
  }

  return found;
}

/** Device hosts as the Android layer sees them; the host registers one. */
export interface AndroidHostProvider {
  /** The host behind a namespaced id; null when the id is this machine's. Throws when its host is gone. */
  resolve: (id: string) => {
    hostId: string;
    label: string;
    machine: DeviceMachine;
    serial: string;
  } | null;
  /** Hosts worth asking for devices right now. */
  listable: () => { hostId: string; label: string; machine: DeviceMachine }[];
  /** The id a host's serial (or AVD name) goes by everywhere else. */
  qualify: (hostId: string, serial: string) => string;
}

let hostProvider: AndroidHostProvider | null = null;

export function setAndroidHostProvider(p: AndroidHostProvider | null): void {
  hostProvider = p;
}

export function androidHostProvider(): AndroidHostProvider | null {
  return hostProvider;
}

/** Where an Android id lives and what its machine calls it. */
export interface AndroidTarget {
  android: AndroidMachine;
  hostId: string | null;
  label?: string;
  /** The serial (or AVD name) on its own machine. */
  serial: string;
}

let localAndroid: AndroidMachine | null = null;

/** This machine's tools; `findLocal` is how the SDK is found here. */
export function localAndroidMachine(
  findLocal: () => Promise<AndroidTools>,
): AndroidMachine {
  localAndroid ??= new AndroidMachine(localMachine, findLocal);

  return localAndroid;
}

/** Resolve an id against the registered device hosts, else this machine. */
export function resolveAndroidTarget(
  id: string,
  local: AndroidMachine,
): AndroidTarget {
  const remote = hostProvider?.resolve(id) ?? null;
  if (!remote) {
    return { android: local, hostId: null, serial: id };
  }

  return {
    android: androidOn(remote.machine),
    hostId: remote.hostId,
    label: remote.label,
    serial: remote.serial,
  };
}
