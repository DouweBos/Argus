/**
 * Live Actions run and pull request checks cards in chat, shared by every card
 * showing the same run so one run makes one read. A failed read keeps the last
 * card and marks it stale (spec/components/actions-run-card.md).
 */

import type {
  CiCardSource,
  CiChecksCard,
  CiRunCard,
} from "@argus/remote-protocol";
import { type CiReadFailure, isCapabilityDenied } from "@argus/client-core";
import { create } from "zustand";
import { request } from "../lib/request";
import { currentTransport } from "./connection";

export interface CiCardEntry<C> {
  card?: C;
  /** When `card` was read. */
  readAt?: number;
  /** Why the last read failed; null when it landed. */
  failure: CiReadFailure | null;
}

export interface RunCardParams {
  repo: string | null;
  runId: number;
  sessionId: string | null;
  source: CiCardSource;
}

export interface ChecksCardParams {
  repo: string | null;
  number: number | null;
  sessionId: string | null;
  source: CiCardSource;
}

/** One run is one card wherever it's linked from: its repository and id. */
export function runCardKey(p: RunCardParams): string {
  return `run:${p.repo?.toLowerCase() ?? `session:${p.sessionId ?? ""}`}:${p.runId}`;
}

export function checksCardKey(p: ChecksCardParams): string {
  return `checks:${p.repo?.toLowerCase() ?? `session:${p.sessionId ?? ""}`}:${p.number ?? "branch"}`;
}

/** Two cards of one run on screen read once between them. */
const MIN_GAP_MS = 5_000;

interface CiCardsState {
  runs: Record<string, CiCardEntry<CiRunCard>>;
  checks: Record<string, CiCardEntry<CiChecksCard>>;
  readRun: (p: RunCardParams) => Promise<void>;
  readChecks: (p: ChecksCardParams) => Promise<void>;
}

const inFlight = new Set<string>();
const lastAsked = new Map<string, number>();

function claim(key: string): boolean {
  const now = Date.now();
  if (inFlight.has(key) || now - (lastAsked.get(key) ?? 0) < MIN_GAP_MS) {
    return false;
  }
  inFlight.add(key);
  lastAsked.set(key, now);

  return true;
}

type Settled<C> = { card: C } | { failure: CiReadFailure };

/** Rate-limited reads, like errors, keep what came before. */
function nextEntry<C extends { unavailable: string | null }>(
  prev: CiCardEntry<C> | undefined,
  read: Settled<C>,
): CiCardEntry<C> {
  if ("card" in read && read.card.unavailable !== "rate_limited") {
    return { card: read.card, readAt: Date.now(), failure: null };
  }

  return {
    card: prev?.card,
    readAt: prev?.readAt,
    failure: "failure" in read ? read.failure : "rate_limited",
  };
}

async function settle<C>(
  fetch: () => Promise<C>,
  key: string,
): Promise<Settled<C>> {
  try {
    return { card: await fetch() };
  } catch (error) {
    // A scoped grant can't read Actions: the pill stays, with no card.
    return { failure: isCapabilityDenied(error) ? "denied" : "error" };
  } finally {
    inFlight.delete(key);
  }
}

export const useCiCardsStore = create<CiCardsState>()((set) => {
  async function read<C>(
    key: string,
    fetch: () => Promise<C>,
    store: (read: Settled<C>) => void,
  ): Promise<void> {
    if (claim(key)) {
      store(await settle(fetch, key));
    }
  }

  return {
    runs: {},
    checks: {},
    readRun: (p) => {
      const key = runCardKey(p);

      return read(key, async () => {
        const t = currentTransport();
        if (!t) {
          throw new Error("offline");
        }
        const { card } = await request(
          t,
          "actions.run_card",
          {
            run_id: p.runId,
            source: p.source,
            ...(p.repo ? { repo: p.repo } : {}),
            ...(p.sessionId ? { session_id: p.sessionId } : {}),
          },
          { background: true },
        );

        return card;
      }, (card) =>
        set((s) => ({ runs: { ...s.runs, [key]: nextEntry(s.runs[key], card) } })),
      );
    },
    readChecks: (p) => {
      const key = checksCardKey(p);

      return read(key, async () => {
        const t = currentTransport();
        if (!t) {
          throw new Error("offline");
        }
        const { card } = await request(
          t,
          "actions.checks_card",
          {
            source: p.source,
            ...(p.repo ? { repo: p.repo } : {}),
            ...(p.number ? { number: p.number } : {}),
            ...(p.sessionId ? { session_id: p.sessionId } : {}),
          },
          { background: true },
        );

        return card;
      }, (card) =>
        set((s) => ({
          checks: { ...s.checks, [key]: nextEntry(s.checks[key], card) },
        })),
      );
    },
  };
});
