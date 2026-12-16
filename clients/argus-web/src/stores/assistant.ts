/**
 * The Argus assistant: its one chat agent on the computer, and the
 * changes it made (settings, automations, teammates), so each change card knows whether it can still be undone.
 */

import { create } from "zustand";
import type {
  AssistantChange,
  AssistantSurface,
  OpenedAssistant,
} from "@argus/remote-protocol";
import { request } from "../lib/request";
import { readyTransport } from "./connection";
import { useTranscriptsStore } from "./transcripts";

interface AssistantState {
  opened: OpenedAssistant | null;
  opening: boolean;
  error: string | null;
  /** By change id; only changes the host still remembers can be undone. */
  changes: Record<string, AssistantChange>;
  undoing: string[];
  catchingUp: string[];
  /** Start or wake the chat; resolves to it, or null when it can't. */
  open: (surface: AssistantSurface) => Promise<OpenedAssistant | null>;
  /** A fresh chat. */
  reset: () => Promise<void>;
  /** Open the chat and send it `text`. */
  ask: (text: string, surface: AssistantSurface) => Promise<void>;
  loadChanges: () => Promise<void>;
  /** Ask the computer once whether a change seen in the chat can still be undone. */
  ensureChange: (changeId: string) => void;
  undo: (changeId: string) => Promise<void>;
  /** Start a follow line's Catch up; the change then names its run. */
  catchUp: (changeId: string) => Promise<void>;
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return typeof error === "string" ? error : "The assistant didn't answer.";
}

const byId = (changes: AssistantChange[]) =>
  Object.fromEntries(changes.map((c) => [c.id, c]));

let pendingOpen: Promise<OpenedAssistant | null> | null = null;
const askedFor = new Set<string>();

export const useAssistantStore = create<AssistantState>()((set, get) => ({
  opened: null,
  opening: false,
  error: null,
  changes: {},
  undoing: [],
  catchingUp: [],

  open: (surface) => {
    const known = get().opened;
    if (known) {
      return Promise.resolve(known);
    }
    const t = readyTransport();
    if (!t) {
      return Promise.resolve(null);
    }
    // The panel and Home's ask bar can both ask at once; one agent answers both.
    if (!pendingOpen) {
      set({ opening: true, error: null });
      pendingOpen = request(t, "assistant.open", { client: "web", surface })
        .then((opened) => {
          set({ opened, opening: false });

          return opened;
        })
        .catch((error: unknown) => {
          set({ opening: false, error: errorText(error) });

          return null;
        })
        .finally(() => {
          pendingOpen = null;
        });
    }

    return pendingOpen;
  },

  reset: async () => {
    const t = readyTransport();
    if (!t) {
      return;
    }
    set({ opening: true, error: null });
    try {
      const opened = await request(t, "assistant.reset", { client: "web" });
      set({ opened, opening: false });
    } catch (error) {
      set({ opening: false, error: errorText(error) });
    }
  },

  ask: async (text, surface) => {
    const message = text.trim();
    if (!message) {
      return;
    }
    const opened = await get().open(surface);
    if (opened) {
      await useTranscriptsStore.getState().sendMessage(opened.agent_id, message);
    }
  },

  loadChanges: async () => {
    const t = readyTransport();
    if (!t) {
      return;
    }
    const { changes } = await request(
      t,
      "assistant.changes",
      {},
      { background: true },
    );
    set({ changes: byId(changes) });
  },

  ensureChange: (changeId) => {
    if (get().changes[changeId] || askedFor.has(changeId)) {
      return;
    }
    askedFor.add(changeId);
    get()
      .loadChanges()
      .catch(() => askedFor.delete(changeId));
  },

  undo: async (changeId) => {
    const t = readyTransport();
    if (!t || get().undoing.includes(changeId)) {
      return;
    }
    set((s) => ({ undoing: [...s.undoing, changeId] }));
    try {
      const { change } = await request(t, "assistant.undo", {
        change_id: changeId,
      });
      set((s) => ({ changes: { ...s.changes, [change.id]: change } }));
    } finally {
      set((s) => ({ undoing: s.undoing.filter((id) => id !== changeId) }));
    }
  },

  catchUp: async (changeId) => {
    const t = readyTransport();
    if (!t || get().catchingUp.includes(changeId)) {
      return;
    }
    set((s) => ({ catchingUp: [...s.catchingUp, changeId] }));
    try {
      const { change } = await request(t, "assistant.catch_up", {
        change_id: changeId,
      });
      set((s) => ({ changes: { ...s.changes, [change.id]: change } }));
    } finally {
      set((s) => ({
        catchingUp: s.catchingUp.filter((id) => id !== changeId),
      }));
    }
  },
}));

export function resetAssistant(): void {
  pendingOpen = null;
  askedFor.clear();
  useAssistantStore.setState({
    opened: null,
    opening: false,
    error: null,
    changes: {},
    undoing: [],
    catchingUp: [],
  });
}
