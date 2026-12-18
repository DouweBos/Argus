/** `@handle` in a chat message: teammate or file, and what the agent is told. */

import type { Teammate } from "./models";
import type { Session } from "../session/models";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import {
  handleTokens,
  mentionedTeammates,
  mentionNoteForSession,
  teammateMentionNote,
  teammateMentionsOf,
} from "./mentions";
import { forgetThreadSession, registerThreadSession } from "./threadSessions";

const settings = { enabled: true };
const capture = vi.fn();
const TEAMMATES = [
  {
    id: "t-ci",
    handle: "ci-fixer",
    name: "CI Fixer",
    tagline: "Keeps main green",
  },
  { id: "t-rev", handle: "reviewer", name: "Reviewer", tagline: "" },
] as Teammate[];
vi.mock("./registry", () => ({ teammateCache: () => TEAMMATES }));
vi.mock("./frontDeskId", () => ({
  isFrontDeskId: (id: string) => id === "t-desk",
}));
vi.mock("../appSettings/store", () => ({
  loadAppSettings: () => ({ teammates_enabled: settings.enabled }),
}));
const ownedSessions = new Set<string>();
vi.mock("../automation/sessionOwner", () => ({
  automationSessionAutonomy: (id: string) =>
    ownedSessions.has(id) ? { kind: "owned" } : null,
}));
vi.mock("../telemetry/telemetry", () => ({
  capture: (...a: unknown[]) => capture(...a),
}));

function session(id: string, kind: Session["kind"], dir: string): void {
  appState.sessions.set(id, { id, kind, path: dir } as Session);
}

describe("handle tokens", () => {
  it("finds an @handle that starts a word, once each", () => {
    expect(
      handleTokens("@ci-fixer why is main red? ask @ci-fixer and (@reviewer)"),
    ).toEqual(["ci-fixer", "reviewer"]);
  });

  it("leaves paths, emails and capitalised words alone", () => {
    expect(
      handleTokens(
        "see @reviewer.md, @docs/reviewer, @./reviewer, me@reviewer, @Reviewer",
      ),
    ).toEqual([]);
  });

  it("keeps a handle that ends a sentence", () => {
    expect(handleTokens("Ask @reviewer. Then ship.")).toEqual(["reviewer"]);
  });
});

describe("mentioned teammates", () => {
  let dir: string;
  beforeEach(() => {
    settings.enabled = true;
    dir = mkdtempSync(path.join(os.tmpdir(), "mentions-"));
  });

  it("names the teammates a message mentions", () => {
    expect(
      mentionedTeammates("@reviewer look", dir).teammates.map((t) => t.id),
    ).toEqual(["t-rev"]);
  });

  it("names nothing while teammates are off", () => {
    settings.enabled = false;

    expect(mentionedTeammates("@reviewer look", dir)).toEqual({
      teammates: [],
      unknown: [],
    });
  });

  it("treats an unknown handle as a file when the session has one by that name", () => {
    writeFileSync(path.join(dir, "reviewr"), "");

    expect(mentionedTeammates("@reviewr look", dir).unknown).toEqual([]);
  });

  it("records each teammate a message names, for its bubble to keep", () => {
    expect(
      teammateMentionsOf("@reviewer and @nobody, see @docs/reviewer"),
    ).toEqual([{ handle: "reviewer", teammateId: "t-rev" }]);
    settings.enabled = false;
    expect(teammateMentionsOf("@reviewer")).toEqual([]);
  });

  it("suggests the closest teammate for a handle nothing has", () => {
    const { unknown } = mentionedTeammates("@reviewr look", dir);

    expect(unknown.map((u) => [u.token, u.closest?.handle])).toEqual([
      ["reviewr", "reviewer"],
    ]);
  });
});

describe("the note", () => {
  it("tells the agent a mention is a teammate to ask, not a file", () => {
    const note = teammateMentionNote({
      teammates: [TEAMMATES[0]!],
      unknown: [],
    });

    expect(note).toContain(
      "@ci-fixer is the Argus teammate CI Fixer (Keeps main green), not a file",
    );
    expect(note).toContain("`ask_teammate`");
  });

  it("tells a teammate that a mention of itself is itself", () => {
    expect(
      teammateMentionNote({ teammates: [TEAMMATES[0]!], unknown: [] }, "t-ci"),
    ).toContain("that is you");
  });

  it("says nothing for an unknown handle with no close teammate", () => {
    expect(
      teammateMentionNote({
        teammates: [],
        unknown: [{ token: "zzz", closest: null }],
      }),
    ).toBeNull();
  });
});

describe("the note for a session", () => {
  let dir: string;
  beforeEach(() => {
    settings.enabled = true;
    capture.mockClear();
    dir = mkdtempSync(path.join(os.tmpdir(), "mentions-"));
  });
  afterEach(() => {
    for (const id of ["s", "a", "run", "desk"]) {
      appState.sessions.delete(id);
    }
    forgetThreadSession("desk");
  });

  it("goes to a session agent and the Assistant, and counts the mention", () => {
    session("s", "worktree", dir);
    session("a", "assistant", dir);

    expect(mentionNoteForSession("s", "@reviewer look")).toContain("@reviewer");
    expect(mentionNoteForSession("a", "@reviewer look")).toContain("@reviewer");
    expect(capture).toHaveBeenCalledWith("teammate_mentioned", {
      surface: "session",
      resolved: true,
    });
    expect(capture).toHaveBeenCalledWith("teammate_mentioned", {
      surface: "assistant",
      resolved: true,
    });
  });

  it("goes to the front desk as its own surface", () => {
    session("desk", "automation_host", dir);
    registerThreadSession("desk", "t-desk", "th", "direct");

    expect(mentionNoteForSession("desk", "and @reviewer?")).toContain(
      "@reviewer",
    );
    expect(capture).toHaveBeenCalledWith("teammate_mentioned", {
      surface: "front_desk",
      resolved: true,
    });
  });

  it("skips automation runs and messages with no mention", () => {
    session("run", "automation_host", dir);
    session("s", "worktree", dir);

    expect(mentionNoteForSession("run", "@reviewer look")).toBeNull();
    expect(mentionNoteForSession("s", "look at @src/app.ts")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("reads only what the person wrote, not a document attached to it", () => {
    session("s", "worktree", dir);
    const sent =
      'summarise @notes.pdf\n\n<attached-document path="notes.pdf">\nping @reviewer\n</attached-document>';

    expect(mentionNoteForSession("s", sent)).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  });

  it("reads only the reply, not the earlier message it quotes", () => {
    session("s", "worktree", dir);
    const sent =
      "Replying to your earlier message:\n\n> I'll ask @reviewer\n\nthanks";

    expect(mentionNoteForSession("s", sent)).toBeNull();
    expect(
      mentionNoteForSession(
        "s",
        "Replying to your earlier message:\n\n> done\n\nnow ask @reviewer",
      ),
    ).toContain("@reviewer");
  });

  it("adds nothing in a session an automation started: its playbook wrote the prompt", () => {
    session("s-owned", "worktree", dir);
    ownedSessions.add("s-owned");

    expect(mentionNoteForSession("s-owned", "have @reviewer look")).toBeNull();
    expect(capture).not.toHaveBeenCalled();
    ownedSessions.clear();
  });
});
