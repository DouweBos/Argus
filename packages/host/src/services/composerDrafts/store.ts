/**
 * Each agent's unsent composer message, kept here so it follows the user
 * between devices (spec/composites/shared-drafts.md). Not the reply an agent is
 * still writing — that is `agent/conversation/drafts.ts`.
 *
 * One JSON file per agent under `$ARGUS_HOME/composer-drafts/`, so a restart
 * keeps them. Every change broadcasts `agent:composer-draft:<id>` with only
 * what changed, so typing never resends the images.
 */

import type {
  ComposerDraft,
  ComposerDraftChange,
  ComposerDraftClient,
  ComposerDraftElement,
  ComposerDraftImage,
  ComposerDraftImageEdits,
} from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import { addHostEventSink, emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { appState } from "../../state";
import { capture } from "../telemetry/telemetry";

/** Who is writing: the device for the hand-off check, `origin` for the echo. */
export interface DraftWriter {
  /** The paired device's id; the app on this machine is `console`. */
  device: string;
  origin?: string;
  client?: ComposerDraftClient;
}

interface StoredDraft extends ComposerDraft {
  /** The agent's session when it was last written, so deleting the session drops it. */
  session_id: string | null;
  /** The device the draft was started on, and whether another picked it up since. */
  started_on?: { device: string; client: ComposerDraftClient | null };
  handed_off?: boolean;
}

let drafts: Map<string, StoredDraft> | null = null;
/** The app each device last wrote from, for a send that doesn't say. */
const clientOfDevice = new Map<string, ComposerDraftClient>();

function directory(): string {
  return path.join(argusHomeDir(), "composer-drafts");
}

/** Agent ids can carry slashes; a file name mustn't. */
function fileOf(agentId: string): string {
  return path.join(directory(), `${Buffer.from(agentId).toString("hex")}.json`);
}

function all(): Map<string, StoredDraft> {
  if (drafts) {
    return drafts;
  }
  drafts = new Map();
  let names: string[] = [];
  try {
    names = fs.readdirSync(directory());
  } catch {
    return drafts;
  }
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    try {
      const draft = JSON.parse(
        fs.readFileSync(path.join(directory(), name), "utf8"),
      ) as StoredDraft;
      drafts.set(draft.agent_id, draft);
    } catch (err) {
      warn(`[composer-drafts] skipping unreadable ${name}:`, err);
    }
  }

  return drafts;
}

function empty(agentId: string): StoredDraft {
  return {
    agent_id: agentId,
    text: "",
    text_rev: 0,
    updated_at: 0,
    images: [],
    picked_elements: [],
    session_id: null,
  };
}

function isEmpty(d: ComposerDraft): boolean {
  return (
    d.text.trim() === "" &&
    d.images.length === 0 &&
    d.picked_elements.length === 0
  );
}

function toWire(d: StoredDraft): ComposerDraft {
  return {
    agent_id: d.agent_id,
    text: d.text,
    text_rev: d.text_rev,
    updated_at: d.updated_at,
    images: d.images,
    picked_elements: d.picked_elements,
  };
}

function persist(d: StoredDraft): void {
  const file = fileOf(d.agent_id);
  try {
    // Text alone keeps its revision, so a later write never goes backwards.
    if (isEmpty(d) && d.text_rev === 0) {
      fs.rmSync(file, { force: true });

      return;
    }
    fs.mkdirSync(directory(), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(d));
    fs.renameSync(temp, file);
  } catch (err) {
    warn(`[composer-drafts] could not save ${d.agent_id}:`, err);
  }
}

function emit(change: ComposerDraftChange): void {
  emitHostEvent(`agent:composer-draft:${change.agent_id}`, change);
}

export function getComposerDraft(agentId: string): ComposerDraft {
  return toWire(all().get(agentId) ?? empty(agentId));
}

/** Applies a write, persists it and notes a hand-off to another device. */
function write(
  agentId: string,
  writer: DraftWriter,
  change: (d: StoredDraft) => boolean,
  event: (
    d: StoredDraft,
  ) => Omit<ComposerDraftChange, "agent_id" | "origin" | "updated_at">,
): ComposerDraft {
  const map = all();
  const draft = map.get(agentId) ?? empty(agentId);
  const wasEmpty = isEmpty(draft);
  if (writer.client) {
    clientOfDevice.set(writer.device, writer.client);
  }
  if (!change(draft)) {
    return toWire(draft);
  }
  draft.updated_at = Date.now();
  draft.session_id =
    appState.agents.get(agentId)?.sessionId ?? draft.session_id;
  if (wasEmpty || !draft.started_on) {
    draft.started_on = { device: writer.device, client: writer.client ?? null };
    draft.handed_off = false;
  } else {
    noteHandOff(draft, writer.device, "edit");
  }
  map.set(agentId, draft);
  persist(draft);
  emit({
    agent_id: agentId,
    origin: writer.origin ?? null,
    updated_at: draft.updated_at,
    ...event(draft),
  });

  return toWire(draft);
}

function noteHandOff(
  draft: StoredDraft,
  device: string,
  via: "edit" | "send",
): void {
  if (
    !draft.started_on ||
    draft.handed_off ||
    draft.started_on.device === device
  ) {
    return;
  }
  draft.handed_off = true;
  capture("composer_draft_handoff", {
    from_client: draft.started_on.client ?? "unknown",
    to_client: clientOfDevice.get(device) ?? "unknown",
    via,
    has_text: draft.text.trim() !== "",
    has_images: draft.images.length > 0,
    has_elements: draft.picked_elements.length > 0,
  });
}

/** Last writer wins. */
export function setComposerDraftText(
  agentId: string,
  text: string,
  writer: DraftWriter,
): ComposerDraft {
  return write(
    agentId,
    writer,
    (d) => {
      if (d.text === text) {
        return false;
      }
      d.text = text;
      d.text_rev += 1;

      return true;
    },
    (d) => ({ kind: "text", text: d.text, text_rev: d.text_rev }),
  );
}

/** Images whose id the draft already holds are skipped, so a retry adds nothing twice. */
export function addComposerDraftImages(
  agentId: string,
  images: ComposerDraftImage[],
  writer: DraftWriter,
): ComposerDraft {
  let added: ComposerDraftImage[] = [];

  return write(
    agentId,
    writer,
    (d) => {
      const held = new Set(d.images.map((i) => i.id));
      added = images.filter((i) => !held.has(i.id));
      d.images.push(...added);

      return added.length > 0;
    },
    () => ({ kind: "images_added", images: added }),
  );
}

export function removeComposerDraftImage(
  agentId: string,
  imageId: string,
  writer: DraftWriter,
): ComposerDraft {
  return write(
    agentId,
    writer,
    (d) => {
      const before = d.images.length;
      d.images = d.images.filter((i) => i.id !== imageId);

      return d.images.length !== before;
    },
    () => ({ kind: "image_removed", image_id: imageId }),
  );
}

export function setComposerDraftImageEdits(
  agentId: string,
  imageId: string,
  edits: ComposerDraftImageEdits | null,
  writer: DraftWriter,
): ComposerDraft {
  return write(
    agentId,
    writer,
    (d) => {
      const image = d.images.find((i) => i.id === imageId);
      if (!image) {
        return false;
      }
      image.edits = edits;

      return true;
    },
    () => ({ kind: "image_edits", image_id: imageId, edits }),
  );
}

export function setComposerDraftElements(
  agentId: string,
  elements: ComposerDraftElement[],
  writer: DraftWriter,
): ComposerDraft {
  return write(
    agentId,
    writer,
    (d) => {
      d.picked_elements = elements;

      return true;
    },
    (d) => ({ kind: "elements", picked_elements: d.picked_elements }),
  );
}

/** Empties the draft; the text revision carries on so a late write can't win. */
export function clearComposerDraft(
  agentId: string,
  writer?: DraftWriter,
): void {
  const draft = all().get(agentId);
  if (!draft || (isEmpty(draft) && draft.text === "")) {
    return;
  }
  draft.text = "";
  draft.text_rev += 1;
  draft.images = [];
  draft.picked_elements = [];
  draft.updated_at = Date.now();
  draft.started_on = undefined;
  draft.handed_off = false;
  persist(draft);
  emit({
    agent_id: agentId,
    kind: "cleared",
    origin: writer?.origin ?? null,
    updated_at: draft.updated_at,
    text_rev: draft.text_rev,
  });
}

/** The host accepted a message for the agent: whoever sent it, the draft went with it. */
export function clearComposerDraftOnSend(
  agentId: string,
  device: string,
): void {
  const draft = all().get(agentId);
  if (!draft || isEmpty(draft)) {
    return;
  }
  noteHandOff(draft, device, "send");
  clearComposerDraft(agentId);
}

/** Forget a draft without a trace, for an agent that is gone. */
export function dropComposerDraft(agentId: string): void {
  if (all().delete(agentId)) {
    fs.rmSync(fileOf(agentId), { force: true });
  }
}

let detach: (() => void) | null = null;

/** Drop the drafts of a deleted session's agents. Idempotent. */
export function initComposerDrafts(): void {
  detach?.();
  detach = addHostEventSink((channel, args) => {
    if (channel !== "session:deleted" || typeof args[0] !== "string") {
      return;
    }
    for (const draft of [...all().values()]) {
      if (draft.session_id === args[0]) {
        dropComposerDraft(draft.agent_id);
      }
    }
  });
}

/** Tests: forget what's in memory so the next read comes from disk. */
export function resetComposerDraftsForTests(): void {
  drafts = null;
  clientOfDevice.clear();
}
