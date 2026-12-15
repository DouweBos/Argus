/** Shared composer drafts: last-writer-wins text, images by id, cleared on send, kept across restarts. */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addHostEventSink,
  emitHostEvent,
  resetHostEventSinks,
} from "@argus/host/bus";

vi.mock("../../state", () => ({
  appState: { agents: new Map([["a1", { sessionId: "s1" }]]) },
}));
const capture = vi.fn();
vi.mock("../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => capture(...args),
}));

const drafts = await import("./store");

const mac = { device: "mac", client: "mac" as const, origin: "m" };
const phone = { device: "phone", client: "ios" as const, origin: "p" };
const image = (id: string) => ({ id, data: "AAAA", media_type: "image/png" });

let home: string;
let events: { channel: string; payload: Record<string, unknown> }[];

describe("composer drafts", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-drafts-"));
    process.env.ARGUS_HOME = home;
    drafts.resetComposerDraftsForTests();
    capture.mockClear();
    events = [];
    resetHostEventSinks();
    addHostEventSink((channel, args) =>
      events.push({ channel, payload: args[0] as Record<string, unknown> }),
    );
  });

  afterEach(() => {
    delete process.env.ARGUS_HOME;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("starts empty", () => {
    expect(drafts.getComposerDraft("a1")).toEqual({
      agent_id: "a1",
      text: "",
      text_rev: 0,
      updated_at: 0,
      images: [],
      picked_elements: [],
    });
  });

  it("takes the last text written, bumping its revision and naming the writer", () => {
    drafts.setComposerDraftText("a1", "hello", mac);
    const draft = drafts.setComposerDraftText("a1", "hello there", phone);

    expect(draft.text).toBe("hello there");
    expect(draft.text_rev).toBe(2);
    expect(events.at(-1)).toMatchObject({
      channel: "agent:composer-draft:a1",
      payload: { kind: "text", text: "hello there", text_rev: 2, origin: "p" },
    });
  });

  it("ignores a text write that changes nothing", () => {
    drafts.setComposerDraftText("a1", "same", mac);
    events = [];
    drafts.setComposerDraftText("a1", "same", phone);

    expect(events).toEqual([]);
    expect(drafts.getComposerDraft("a1").text_rev).toBe(1);
  });

  it("keeps images from two devices, each once, and sends only the new ones", () => {
    drafts.addComposerDraftImages("a1", [image("x")], mac);
    const draft = drafts.addComposerDraftImages(
      "a1",
      [image("x"), image("y")],
      phone,
    );

    expect(draft.images.map((i) => i.id)).toEqual(["x", "y"]);
    expect(events.at(-1)?.payload).toMatchObject({
      kind: "images_added",
      images: [image("y")],
    });
  });

  it("removes an image and sets its edits by id", () => {
    drafts.addComposerDraftImages("a1", [image("x"), image("y")], mac);
    const edits = {
      rotation: 90,
      crop: null,
      marks: [],
      strokes: [],
      redactions: [],
    };
    drafts.setComposerDraftImageEdits("a1", "y", edits, phone);
    const draft = drafts.removeComposerDraftImage("a1", "x", phone);

    expect(draft.images).toEqual([{ ...image("y"), edits }]);
    expect(events.at(-1)?.payload).toMatchObject({
      kind: "image_removed",
      image_id: "x",
    });
  });

  it("replaces the picked elements", () => {
    const element = {
      id: "e",
      source: "browser" as const,
      title: "button",
      context: "ctx",
    };
    const draft = drafts.setComposerDraftElements("a1", [element], mac);

    expect(draft.picked_elements).toEqual([element]);
  });

  it("survives a restart", () => {
    drafts.setComposerDraftText("a1", "kept", mac);
    drafts.addComposerDraftImages("a1", [image("x")], mac);
    drafts.resetComposerDraftsForTests();

    expect(drafts.getComposerDraft("a1")).toMatchObject({
      text: "kept",
      text_rev: 1,
      images: [image("x")],
    });
  });

  it("clears on send, keeping the revision climbing", () => {
    drafts.setComposerDraftText("a1", "go", mac);
    drafts.addComposerDraftImages("a1", [image("x")], mac);
    drafts.clearComposerDraftOnSend("a1", "mac");

    expect(drafts.getComposerDraft("a1")).toMatchObject({
      text: "",
      text_rev: 2,
      images: [],
    });
    expect(events.at(-1)?.payload).toMatchObject({
      kind: "cleared",
      text_rev: 2,
    });
    drafts.resetComposerDraftsForTests();
    expect(drafts.getComposerDraft("a1").text_rev).toBe(2);
  });

  it("drops the drafts of a deleted session", () => {
    drafts.initComposerDrafts();
    drafts.setComposerDraftText("a1", "gone soon", mac);
    emitHostEvent("session:deleted", "s1");
    drafts.resetComposerDraftsForTests();

    expect(drafts.getComposerDraft("a1").text).toBe("");
    expect(fs.readdirSync(path.join(home, "composer-drafts"))).toEqual([]);
  });

  it("counts a draft picked up on another device once", () => {
    drafts.setComposerDraftText("a1", "from the mac", mac);
    drafts.addComposerDraftImages("a1", [image("x")], phone);
    drafts.setComposerDraftText("a1", "and more", phone);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("composer_draft_handoff", {
      from_client: "mac",
      to_client: "ios",
      via: "edit",
      has_text: true,
      has_images: true,
      has_elements: false,
    });
  });

  it("counts a draft sent from another device than it was started on", () => {
    drafts.setComposerDraftText("a1", "from the phone", phone);
    drafts.setComposerDraftText("a2", "seen", mac);
    drafts.clearComposerDraftOnSend("a1", "mac");

    expect(capture).toHaveBeenCalledWith(
      "composer_draft_handoff",
      expect.objectContaining({
        from_client: "ios",
        to_client: "mac",
        via: "send",
      }),
    );
  });

  it("doesn't count edits on the device that started it", () => {
    drafts.setComposerDraftText("a1", "one", mac);
    drafts.setComposerDraftText("a1", "two", mac);
    drafts.clearComposerDraftOnSend("a1", "mac");

    expect(capture).not.toHaveBeenCalled();
  });
});
