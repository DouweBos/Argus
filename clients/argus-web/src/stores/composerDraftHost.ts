/** Shared composer drafts and the host: each write, and the merge on load. */

import { mergeDraftOnLoad, notePushed } from "@argus/client-core";
import type { ComposerDraft } from "@argus/remote-protocol";
import {
  type DraftImage,
  draftImageWireEdits,
  fromWireImage,
  sameEdits,
  toWireImage,
} from "../lib/composerDraftWire";
import type { ParamsOf, ResultOf } from "../lib/protocol";
import { request } from "../lib/request";
import {
  clearTimer,
  composerDraft,
  DRAFT_ORIGIN,
  pushTimers,
  releaseReplaced,
  type SharedDraft,
  update,
} from "./composerDraftState";
import { readyTransport, useConnectionStore } from "./connection";
import { unsupportedMethod } from "./notifications";

/** The host answered `unknown method`: this one keeps drafts per device. */
let unsupported = false;

export function resetDraftHostSupport(): void {
  unsupported = false;
}

type DraftMethod =
  | "agents.draft_add_images"
  | "agents.draft_get"
  | "agents.draft_remove_image"
  | "agents.draft_set_elements"
  | "agents.draft_set_image_edits"
  | "agents.draft_set_text";

/** Every draft method, kept out of the notifications log (`notifications.ts`). */
export const DRAFT_METHODS: readonly DraftMethod[] = [
  "agents.draft_add_images",
  "agents.draft_get",
  "agents.draft_remove_image",
  "agents.draft_set_elements",
  "agents.draft_set_image_edits",
  "agents.draft_set_text",
];

/** A paired connection that's up; a huddle guest has no identity and is refused. */
function sharing(write: boolean) {
  const c = useConnectionStore.getState();
  if (unsupported || !c.identity || (write && !c.hasControl())) {
    return null;
  }

  return readyTransport();
}

/** The answer, or null when the host can't be asked or refused: the change stays dirty. */
async function call<M extends DraftMethod>(
  method: M,
  params: ParamsOf<M>,
): Promise<ResultOf<M> | null> {
  const t = sharing(method !== "agents.draft_get");
  if (!t) {
    return null;
  }
  try {
    return await request(t, method, params, { background: true });
  } catch (error) {
    if (unsupportedMethod(error)) {
      unsupported = true;
    }

    return null;
  }
}

const by = { origin: DRAFT_ORIGIN, client: "web" as const };

/** Ids the host confirmed, minus any this tab never had and hasn't removed. */
function confirmed(d: SharedDraft, host: ComposerDraft): string[] {
  const here = new Set(d.images.map((i) => i.id));
  const removing = new Set(d.syncedImageIds);

  return host.images
    .map((i) => i.id)
    .filter((id) => here.has(id) || removing.has(id));
}

export async function pushText(agentId: string): Promise<void> {
  clearTimer(pushTimers, agentId);
  const sent = composerDraft(agentId).text;
  const res = await call("agents.draft_set_text", {
    agent_id: agentId,
    text: sent,
    ...by,
  });
  if (res) {
    update(agentId, (d) => ({
      ...d,
      sync: notePushed(d.sync, res.draft.text_rev),
      textDirty: d.text === sent ? false : d.textDirty,
      syncedImageIds: confirmed(d, res.draft),
    }));
  }
}

export async function pushAdd(
  agentId: string,
  images: DraftImage[],
): Promise<void> {
  const res = await call("agents.draft_add_images", {
    agent_id: agentId,
    images: images.map(toWireImage),
    ...by,
  });
  if (res) {
    update(agentId, (d) => ({ ...d, syncedImageIds: confirmed(d, res.draft) }));
  }
}

export async function pushRemove(
  agentId: string,
  imageId: string,
): Promise<void> {
  const res = await call("agents.draft_remove_image", {
    agent_id: agentId,
    image_id: imageId,
    ...by,
  });
  if (res) {
    update(agentId, (d) => ({
      ...d,
      syncedImageIds: confirmed(d, res.draft).filter((id) => id !== imageId),
    }));
  }
}

export async function pushEdits(
  agentId: string,
  imageId: string,
): Promise<void> {
  const image = composerDraft(agentId).images.find((i) => i.id === imageId);
  if (!image) {
    return;
  }
  const res = await call("agents.draft_set_image_edits", {
    agent_id: agentId,
    image_id: imageId,
    edits: draftImageWireEdits(image),
    ...by,
  });
  if (res) {
    update(agentId, (d) => {
      const now = d.images.find((i) => i.id === imageId);
      const settled = !now || sameEdits(now.edits, image.edits);

      return {
        ...d,
        syncedImageIds: confirmed(d, res.draft),
        dirtyEditIds: settled
          ? d.dirtyEditIds.filter((id) => id !== imageId)
          : d.dirtyEditIds,
      };
    });
  }
}

async function pushElements(agentId: string): Promise<void> {
  const sent = composerDraft(agentId).elements;
  const res = await call("agents.draft_set_elements", {
    agent_id: agentId,
    picked_elements: sent,
    ...by,
  });
  if (res) {
    update(agentId, (d) => ({
      ...d,
      elementsDirty: d.elements === sent ? false : d.elementsDirty,
    }));
  }
}

/** Fetch the host's draft and merge this tab's copy into it, pushing what only this tab has. */
export async function loadComposerDraft(agentId: string): Promise<void> {
  const res = await call("agents.draft_get", { agent_id: agentId });
  if (!res) {
    return;
  }
  const host = res.draft;
  const local = composerDraft(agentId);
  const hostImages = host.images.map((w) =>
    fromWireImage(
      w,
      local.images.find((i) => i.id === w.id),
    ),
  );
  const merged = mergeDraftOnLoad({
    host: {
      text: host.text,
      images: hostImages,
      elements: host.picked_elements,
    },
    local,
  });
  releaseReplaced(local.images, merged.images);
  update(
    agentId,
    (d) => ({
      ...d,
      text: merged.text,
      textEpoch: merged.text === d.text ? d.textEpoch : d.textEpoch + 1,
      images: merged.images,
      elements: merged.elements,
      textDirty: merged.push.text !== null,
      syncedImageIds: host.images.map((i) => i.id),
      dirtyEditIds: merged.push.editImageIds,
      elementsDirty: merged.push.elements !== null,
      sync: notePushed(d.sync, host.text_rev),
    }),
    { images: true },
  );
  const { push } = merged;
  if (push.text !== null) {
    void pushText(agentId);
  }
  if (push.addImages.length > 0) {
    void pushAdd(agentId, push.addImages);
  }
  push.removeImageIds.forEach((id) => void pushRemove(agentId, id));
  push.editImageIds.forEach((id) => void pushEdits(agentId, id));
  if (push.elements !== null) {
    void pushElements(agentId);
  }
}
