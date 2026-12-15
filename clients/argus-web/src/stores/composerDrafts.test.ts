// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import type {
  ComposerDraft,
  ComposerDraftChange,
  ComposerDraftImage,
} from "@argus/remote-protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftImage } from "../lib/composerDraftWire";
import {
  composerDraft,
  composerDraftSent,
  DRAFT_ORIGIN,
  openComposerDraft,
  receiveComposerDraft,
  resetComposerDrafts,
  resyncComposerDrafts,
  setComposerImages,
  typeComposerText,
} from "./composerDrafts";
import { useConnectionStore } from "./connection";
import {
  installNotifications,
  resetNotificationsForTest,
  useNotificationsStore,
} from "./notifications";

const A = "a1";

/** A host keeping one draft per agent, as `services/drafts` does, minus the events. */
function fakeHost(seed: Partial<ComposerDraft> = {}) {
  const draft: ComposerDraft = {
    agent_id: A,
    text: "",
    text_rev: 0,
    updated_at: 0,
    images: [],
    picked_elements: [],
    ...seed,
  };
  const calls: [string, Record<string, unknown>][] = [];
  type P = Record<string, unknown>;
  const answer = () => ({ draft: structuredClone(draft) });
  const handlers: Record<string, (p: P) => unknown> = {
    "agents.draft_get": answer,
    "agents.draft_set_text": (p) => {
      draft.text = p.text as string;
      draft.text_rev += 1;

      return answer();
    },
    "agents.draft_add_images": (p) => {
      for (const i of p.images as ComposerDraftImage[]) {
        if (!draft.images.some((h) => h.id === i.id)) {
          draft.images.push(i);
        }
      }

      return answer();
    },
    "agents.draft_remove_image": (p) => {
      draft.images = draft.images.filter((i) => i.id !== p.image_id);

      return answer();
    },
    "agents.draft_set_image_edits": (p) => {
      draft.images = draft.images.map((i) =>
        i.id === p.image_id ? { ...i, edits: p.edits as never } : i,
      );

      return answer();
    },
    "agents.draft_set_elements": (p) => {
      draft.picked_elements = p.picked_elements as never;

      return answer();
    },
  };
  const transport = {
    request: vi.fn(async (method: string, params: P) => {
      calls.push([method, params]);
      const handler = handlers[method];
      if (!handler) {
        throw new Error(`unknown method ${method}`);
      }

      return handler(params);
    }),
    disconnect: vi.fn(),
  };
  useConnectionStore.setState({
    transport: transport as unknown as Transport,
    connection: "ready",
    identity: { deviceId: "d" } as never,
    capabilities: ["monitor", "control"],
  });
  const methods = () => calls.map(([m]) => m);

  return { draft, calls, methods };
}

function wireImage(id: string): ComposerDraftImage {
  return {
    id,
    data: "AAAA",
    media_type: "image/png",
    edits: null,
    source: null,
  };
}

function localImage(id: string): DraftImage {
  return {
    id,
    name: `${id}.png`,
    previewUrl: `data:image/png;base64,BBBB`,
    attachment: { data: "BBBB", media_type: "image/png" },
  };
}

function change(c: Partial<ComposerDraftChange>): ComposerDraftChange {
  return { agent_id: A, kind: "text", origin: "mac-1", updated_at: 1, ...c };
}

/** Let the pushes' promises settle. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resetComposerDrafts();
});

afterEach(() => {
  resetComposerDrafts();
  vi.useRealTimers();
});

describe("shared composer drafts", () => {
  it("shows the draft another client saved when the composer opens", async () => {
    fakeHost({ text: "from the mac", text_rev: 4, images: [wireImage("h1")] });
    openComposerDraft(A);
    await settle();
    const d = composerDraft(A);
    expect(d.text).toBe("from the mac");
    expect(d.images.map((i) => i.id)).toEqual(["h1"]);
    expect(d.sync.rev).toBe(4);
    expect(d.textEpoch).toBe(1);
  });

  it("merges this tab's offline edits on load: its text wins, images merge by id", async () => {
    // Typed and attached while the host was out of reach.
    useConnectionStore.setState({ connection: "offline" });
    typeComposerText(A, "typed offline");
    setComposerImages(A, [localImage("l1")]);
    await vi.advanceTimersByTimeAsync(400);
    const host = fakeHost({
      text: "older",
      text_rev: 2,
      images: [wireImage("h1")],
    });
    useConnectionStore.setState({ connection: "offline" });
    await vi.advanceTimersByTimeAsync(400);
    expect(host.methods()).toEqual([]);

    useConnectionStore.setState({ connection: "ready" });
    openComposerDraft(A);
    await settle();
    const d = composerDraft(A);
    expect(d.text).toBe("typed offline");
    expect(d.images.map((i) => i.id)).toEqual(["h1", "l1"]);
    expect(host.draft.text).toBe("typed offline");
    expect(host.draft.images.map((i) => i.id)).toEqual(["h1", "l1"]);
    expect(composerDraft(A).textDirty).toBe(false);
    expect(composerDraft(A).syncedImageIds).toEqual(["h1", "l1"]);
  });

  it("pushes what was typed offline when the connection comes back", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    useConnectionStore.setState({ connection: "offline" });
    typeComposerText(A, "on the train");
    await vi.advanceTimersByTimeAsync(400);
    expect(host.draft.text).toBe("");

    useConnectionStore.setState({ connection: "ready" });
    resyncComposerDrafts();
    await settle();
    expect(host.draft.text).toBe("on the train");
  });

  it("sends typing after a 300 ms pause, with this tab's origin and client", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    typeComposerText(A, "h");
    typeComposerText(A, "hi");
    await vi.advanceTimersByTimeAsync(299);
    expect(host.methods()).not.toContain("agents.draft_set_text");
    await vi.advanceTimersByTimeAsync(1);
    expect(host.calls.at(-1)).toEqual([
      "agents.draft_set_text",
      { agent_id: A, text: "hi", origin: DRAFT_ORIGIN, client: "web" },
    ]);
    expect(composerDraft(A).sync.rev).toBe(1);
    expect(composerDraft(A).textDirty).toBe(false);
  });

  it("holds another client's text while the user types, then applies it once idle", async () => {
    fakeHost();
    openComposerDraft(A);
    await settle();
    typeComposerText(A, "mine");
    await vi.advanceTimersByTimeAsync(500);
    const epoch = composerDraft(A).textEpoch;
    receiveComposerDraft(change({ text: "theirs", text_rev: 7 }));
    expect(composerDraft(A).text).toBe("mine");
    expect(composerDraft(A).textEpoch).toBe(epoch);

    await vi.advanceTimersByTimeAsync(1500);
    expect(composerDraft(A).text).toBe("theirs");
    expect(composerDraft(A).textEpoch).toBe(epoch + 1);
    expect(composerDraft(A).sync.rev).toBe(7);
  });

  it("lets the local text win when it changed during the hold, and pushes it", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    typeComposerText(A, "mine");
    await vi.advanceTimersByTimeAsync(500);
    receiveComposerDraft(change({ text: "theirs", text_rev: 7 }));
    typeComposerText(A, "mine, more");
    await vi.advanceTimersByTimeAsync(2500);
    expect(composerDraft(A).text).toBe("mine, more");
    expect(host.draft.text).toBe("mine, more");
  });

  it("applies another client's text at once when the user is idle", async () => {
    fakeHost();
    openComposerDraft(A);
    await settle();
    receiveComposerDraft(change({ text: "theirs", text_rev: 3 }));
    expect(composerDraft(A).text).toBe("theirs");
    receiveComposerDraft(change({ text: "stale", text_rev: 2 }));
    expect(composerDraft(A).text).toBe("theirs");
  });

  it("skips its own echo", async () => {
    fakeHost();
    openComposerDraft(A);
    await settle();
    receiveComposerDraft(
      change({ text: "echo", text_rev: 9, origin: DRAFT_ORIGIN }),
    );
    expect(composerDraft(A).text).toBe("");
  });

  it("adds and removes another client's images without touching the typed text", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    typeComposerText(A, "half a sentence");
    const epoch = composerDraft(A).textEpoch;
    receiveComposerDraft(
      change({ kind: "images_added", images: [wireImage("p1")] }),
    );
    expect(composerDraft(A).images.map((i) => i.id)).toEqual(["p1"]);
    expect(composerDraft(A).syncedImageIds).toEqual(["p1"]);
    receiveComposerDraft(change({ kind: "image_removed", image_id: "p1" }));
    expect(composerDraft(A).images).toEqual([]);
    expect(composerDraft(A).text).toBe("half a sentence");
    expect(composerDraft(A).textEpoch).toBe(epoch);
    // Applied events are never pushed back.
    expect(host.methods()).not.toContain("agents.draft_add_images");
    expect(host.methods()).not.toContain("agents.draft_remove_image");
  });

  it("pushes an image's edits with stable stroke ids, and takes another client's", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    setComposerImages(A, [localImage("l1")]);
    await settle();
    const edits = {
      rotation: 0 as const,
      crop: null,
      marks: [],
      strokes: [[{ x: 0.1, y: 0.1 }]],
      redactions: [],
    };
    setComposerImages(A, [{ ...composerDraft(A).images[0]!, edits }]);
    await settle();
    const sent = host.draft.images[0]!.edits!;
    expect(sent.strokes[0]!.points).toEqual([{ x: 0.1, y: 0.1 }]);
    expect(composerDraft(A).dirtyEditIds).toEqual([]);

    receiveComposerDraft(
      change({
        kind: "image_edits",
        image_id: "l1",
        edits: { ...sent, rotation: 90 },
      }),
    );
    const image = composerDraft(A).images[0]!;
    expect(image.edits?.rotation).toBe(90);
    expect(image.strokeIds).toEqual([sent.strokes[0]!.id]);
  });

  it("clears text, images and any pending push on a cleared event", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    setComposerImages(A, [localImage("l1")]);
    typeComposerText(A, "about to be sent elsewhere");
    receiveComposerDraft(change({ kind: "cleared", text_rev: 12 }));
    await vi.advanceTimersByTimeAsync(400);
    const d = composerDraft(A);
    expect(d.text).toBe("");
    expect(d.images).toEqual([]);
    expect(d.sync.rev).toBe(12);
    expect(host.methods()).not.toContain("agents.draft_set_text");
  });

  it("clears locally on send without a text push or draft_clear", async () => {
    const host = fakeHost();
    openComposerDraft(A);
    await settle();
    typeComposerText(A, "send me");
    composerDraftSent(A);
    await vi.advanceTimersByTimeAsync(3000);
    expect(composerDraft(A).text).toBe("");
    expect(host.methods()).toEqual(["agents.draft_get"]);
  });

  it("keeps the draft in this tab, quietly, on a host without shared drafts", async () => {
    installNotifications();
    resetNotificationsForTest();
    const host = fakeHost();
    host.calls.length = 0;
    const t = useConnectionStore.getState().transport as unknown as {
      request: ReturnType<typeof vi.fn>;
    };
    t.request.mockImplementation(async (method: string) => {
      host.calls.push([method, {}]);
      throw new Error(`unknown method ${method}`);
    });
    openComposerDraft(A);
    await settle();
    typeComposerText(A, "local only");
    await vi.advanceTimersByTimeAsync(400);
    expect(host.methods()).toEqual(["agents.draft_get"]);
    expect(composerDraft(A).text).toBe("local only");
    expect(useNotificationsStore.getState().entries).toEqual([]);
    // The tab's cache still has it.
    resetComposerDrafts();
    expect(composerDraft(A).text).toBe("local only");
  });

  it("never shares a huddle guest's composer", async () => {
    const host = fakeHost();
    useConnectionStore.setState({ identity: null });
    openComposerDraft(A);
    typeComposerText(A, "guest");
    await vi.advanceTimersByTimeAsync(400);
    expect(host.methods()).toEqual([]);
  });

  it("picks up the text a tab kept before drafts were shared", async () => {
    localStorage.setItem(`argus.draft.${A}`, "from before");
    const host = fakeHost({ text: "", text_rev: 0 });
    openComposerDraft(A);
    await settle();
    expect(composerDraft(A).text).toBe("from before");
    expect(host.draft.text).toBe("from before");
  });
});
