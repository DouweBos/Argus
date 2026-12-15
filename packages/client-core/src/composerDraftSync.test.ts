import { describe, expect, it } from "vitest";
import {
  DRAFT_HOLD_MS,
  initialDraftTextSync,
  mergeDraftOnLoad,
  notePushed,
  noteLocalTyping,
  receiveRemoteText,
  resolveHeldText,
} from "./composerDraftSync";

describe("shared draft text", () => {
  it("applies a remote change when the user is idle", () => {
    const s = noteLocalTyping(initialDraftTextSync(1), 1000);
    const { state, decision } = receiveRemoteText(
      s,
      { text: "remote", rev: 2 },
      "local",
      1000 + DRAFT_HOLD_MS,
    );

    expect(decision).toEqual({ kind: "apply", text: "remote" });
    expect(state.rev).toBe(2);
  });

  it("ignores an older revision and a change it already shows", () => {
    const s = initialDraftTextSync(3);

    expect(
      receiveRemoteText(s, { text: "x", rev: 3 }, "y", 0).decision.kind,
    ).toBe("ignore");
    const same = receiveRemoteText(s, { text: "y", rev: 4 }, "y", 0);
    expect(same.decision.kind).toBe("ignore");
    expect(same.state.rev).toBe(4);
  });

  it("holds a remote change while the user types, then applies it if nothing changed here", () => {
    const typing = noteLocalTyping(initialDraftTextSync(1), 1000);
    const held = receiveRemoteText(
      typing,
      { text: "remote", rev: 2 },
      "local",
      1500,
    );

    expect(held.decision).toEqual({ kind: "hold", at: 1000 + DRAFT_HOLD_MS });
    const early = resolveHeldText(held.state, "local", 2000);
    expect(early.decision).toEqual({ kind: "wait", at: 1000 + DRAFT_HOLD_MS });
    const idle = resolveHeldText(held.state, "local", 1000 + DRAFT_HOLD_MS);
    expect(idle.decision).toEqual({ kind: "apply", text: "remote" });
    expect(idle.state).toMatchObject({ rev: 2, held: null });
  });

  it("lets the local text win when it changed while held", () => {
    const typing = noteLocalTyping(initialDraftTextSync(1), 1000);
    const held = receiveRemoteText(
      typing,
      { text: "remote", rev: 2 },
      "local",
      1500,
    ).state;
    const more = noteLocalTyping(held, 1800);
    const resolved = resolveHeldText(more, "local!", 1800 + DRAFT_HOLD_MS);

    expect(resolved.decision).toEqual({ kind: "push", text: "local!" });
  });

  it("keeps the text a hold began with across a second remote change", () => {
    const typing = noteLocalTyping(initialDraftTextSync(1), 1000);
    const first = receiveRemoteText(typing, { text: "a", rev: 2 }, "l", 1100);
    const second = receiveRemoteText(
      first.state,
      { text: "b", rev: 3 },
      "l",
      1200,
    );

    expect(second.state.held).toEqual({ text: "b", rev: 3, localAtHold: "l" });
    expect(resolveHeldText(second.state, "l", 5000).decision).toEqual({
      kind: "apply",
      text: "b",
    });
  });

  it("drops a held change that this client's own later write overtook", () => {
    const typing = noteLocalTyping(initialDraftTextSync(1), 1000);
    const held = receiveRemoteText(
      typing,
      { text: "remote", rev: 2 },
      "l",
      1100,
    );
    const pushed = notePushed(held.state, 3);

    expect(pushed.held).toBeNull();
    expect(resolveHeldText(pushed, "l!", 5000).decision).toEqual({
      kind: "none",
    });
    expect(notePushed(held.state, 1).held).not.toBeNull();
  });

  it("never moves the revision backwards on a push answer", () => {
    expect(notePushed(initialDraftTextSync(5), 4).rev).toBe(5);
    expect(notePushed(initialDraftTextSync(5), 7).rev).toBe(7);
  });
});

describe("shared draft load", () => {
  const img = (id: string, edits = "") => ({ id, edits });
  const base = {
    text: "",
    textDirty: false,
    images: [] as { id: string; edits: string }[],
    syncedImageIds: [] as string[],
    dirtyEditIds: [] as string[],
    elements: [] as string[],
    elementsDirty: false,
  };

  it("takes the host's draft when nothing was changed here", () => {
    const merged = mergeDraftOnLoad({
      host: { text: "host", images: [img("a")], elements: ["e"] },
      local: {
        ...base,
        text: "stale",
        images: [img("b")],
        syncedImageIds: ["b"],
      },
    });

    expect(merged.text).toBe("host");
    expect(merged.images).toEqual([img("a")]);
    expect(merged.elements).toEqual(["e"]);
    expect(merged.push).toEqual({
      text: null,
      addImages: [],
      removeImageIds: [],
      editImageIds: [],
      elements: null,
    });
  });

  it("pushes what an offline device wrote: its text, new images, removals and edits", () => {
    const merged = mergeDraftOnLoad({
      host: {
        text: "host",
        images: [
          img("kept"),
          img("gone-here"),
          img("edited"),
          img("new-there"),
        ],
        elements: [],
      },
      local: {
        ...base,
        text: "offline words",
        textDirty: true,
        images: [img("kept"), img("edited", "marks"), img("new-here")],
        syncedImageIds: ["kept", "gone-here", "edited"],
        dirtyEditIds: ["edited"],
      },
    });

    expect(merged.text).toBe("offline words");
    expect(merged.images).toEqual([
      img("kept"),
      img("edited", "marks"),
      img("new-there"),
      img("new-here"),
    ]);
    expect(merged.push).toMatchObject({
      text: "offline words",
      addImages: [img("new-here")],
      removeImageIds: ["gone-here"],
      editImageIds: ["edited"],
    });
  });

  it("drops an image removed on another device", () => {
    const merged = mergeDraftOnLoad({
      host: { text: "", images: [], elements: [] },
      local: { ...base, images: [img("a")], syncedImageIds: ["a"] },
    });

    expect(merged.images).toEqual([]);
    expect(merged.push.addImages).toEqual([]);
  });
});
