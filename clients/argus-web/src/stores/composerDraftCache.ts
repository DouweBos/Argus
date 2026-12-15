/** The offline copy of each agent's shared composer draft, in localStorage. */

import type {
  ComposerDraftElement,
  ComposerDraftImageEdits,
} from "@argus/remote-protocol";
import { initialDraftTextSync } from "@argus/client-core";
import {
  draftImageWireEdits,
  fromWireImage,
  toWireImage,
} from "../lib/composerDraftWire";
import type { SharedDraft } from "./composerDraftState";

const metaKey = (agentId: string) => `argus.composerDraft.${agentId}`;
const imagesKey = (agentId: string) => `argus.composerDraftImages.${agentId}`;
/** Before shared drafts: the text alone. */
const legacyKey = (agentId: string) => `argus.draft.${agentId}`;

interface CachedMeta {
  text: string;
  textDirty: boolean;
  rev: number;
  syncedImageIds: string[];
  dirtyEditIds: string[];
  elements: ComposerDraftElement[];
  elementsDirty: boolean;
}

interface CachedImage {
  id: string;
  name: string;
  data: string;
  media_type: string;
  edits: ComposerDraftImageEdits | null;
  source: string | null;
}

function parse<T>(raw: string | null): T | null {
  try {
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function readCache(agentId: string, empty: SharedDraft): SharedDraft {
  const meta = parse<CachedMeta>(localStorage.getItem(metaKey(agentId)));
  if (!meta) {
    const text = localStorage.getItem(legacyKey(agentId)) ?? "";

    return { ...empty, text, textDirty: text.length > 0 };
  }
  const cached = parse<CachedImage[]>(localStorage.getItem(imagesKey(agentId)));
  const images = (cached ?? []).map((c) => ({
    ...fromWireImage(c),
    name: c.name,
  }));

  return {
    ...empty,
    text: meta.text,
    textDirty: meta.textDirty,
    // Images too big to cache are gone here; forgetting their ids keeps the host's.
    syncedImageIds: cached ? meta.syncedImageIds : [],
    dirtyEditIds: meta.dirtyEditIds,
    elements: meta.elements,
    elementsDirty: meta.elementsDirty,
    images,
    sync: initialDraftTextSync(meta.rev),
  };
}

export function writeCache(
  agentId: string,
  d: SharedDraft,
  images: boolean,
): void {
  localStorage.removeItem(legacyKey(agentId));
  const empty =
    !d.text &&
    d.images.length === 0 &&
    d.elements.length === 0 &&
    d.syncedImageIds.length === 0 &&
    !d.textDirty &&
    !d.elementsDirty;
  if (empty && d.sync.rev === 0) {
    localStorage.removeItem(metaKey(agentId));
    localStorage.removeItem(imagesKey(agentId));

    return;
  }
  const meta: CachedMeta = {
    text: d.text,
    textDirty: d.textDirty,
    rev: d.sync.rev,
    syncedImageIds: d.syncedImageIds,
    dirtyEditIds: d.dirtyEditIds,
    elements: d.elements,
    elementsDirty: d.elementsDirty,
  };
  try {
    localStorage.setItem(metaKey(agentId), JSON.stringify(meta));
  } catch {
    // Over quota: the in-memory draft still syncs.
  }
  if (!images) {
    return;
  }
  const cached: CachedImage[] = d.images.map((i) => ({
    ...toWireImage(i),
    name: i.name,
    edits: draftImageWireEdits(i),
    source: i.source ?? null,
  }));
  try {
    localStorage.setItem(imagesKey(agentId), JSON.stringify(cached));
  } catch {
    localStorage.removeItem(imagesKey(agentId));
  }
}
