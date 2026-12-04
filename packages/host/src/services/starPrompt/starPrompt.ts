/**
 * The one-time "Star Argus on GitHub" card. Due after the 5th agent turn that
 * finished well on this machine; "Not now" asks once more 20 turns later, and
 * a second dismissal or a star ends it. State lives here so answering on one
 * client clears the card on every other.
 */

import type {
  StarPromptAction,
  StarPromptClient,
  StarPromptProgress,
  StarPromptResponse,
  StarPromptState,
} from "@argus/remote-protocol";
import { STAR_PROMPT_REPO_URL } from "@argus/remote-protocol";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { emitHostEvent } from "@argus/host/bus";
import { hostPlatform } from "../../platform";
import { loadAppSettings, saveAppSettings } from "../appSettings/store";
import { capture } from "../telemetry/telemetry";

const execFileAsync = promisify(execFile);

export const STAR_PROMPT_CHANGED = "star-prompt:changed";
export const FIRST_ASK_AT = 5;
export const ASK_AGAIN_AFTER = 20;

function progress(): StarPromptProgress {
  return (
    loadAppSettings().star_prompt_progress ?? {
      turns: 0,
      ask_at: FIRST_ASK_AT,
      dismissals: 0,
      done: false,
      shown: false,
    }
  );
}

function isDue(p: StarPromptProgress): boolean {
  return (
    loadAppSettings().star_prompt !== false && !p.done && p.turns >= p.ask_at
  );
}

export function starPromptState(): StarPromptState {
  return { due: isDue(progress()) };
}

function save(next: StarPromptProgress): void {
  saveAppSettings({ star_prompt_progress: next });
}

function announce(): void {
  emitHostEvent(STAR_PROMPT_CHANGED, starPromptState());
}

/**
 * One agent turn finished without error. Stops counting once the card is due
 * or answered, so a card left on screen costs no writes.
 */
export function noteSuccessfulTurn(): void {
  const p = progress();
  if (
    p.done ||
    p.turns >= p.ask_at ||
    loadAppSettings().star_prompt === false
  ) {
    return;
  }
  const next = { ...p, turns: p.turns + 1 };
  save(next);
  if (isDue(next)) {
    announce();
  }
}

/** The settings toggle flipped: show or hide the card everywhere. */
export function announceStarPrompt(): void {
  announce();
}

async function starWithGh(): Promise<boolean> {
  try {
    await execFileAsync(
      "gh",
      [
        "api",
        "-X",
        "PUT",
        `/user/starred${new URL(STAR_PROMPT_REPO_URL).pathname}`,
      ],
      { timeout: 15_000 },
    );

    return true;
  } catch {
    return false;
  }
}

function finish(p: StarPromptProgress): void {
  save({ ...p, done: true });
  announce();
}

/** `openHere`: the request came from the app on this computer, which the
 * repo page can open in when starring isn't possible. */
export async function respondStarPrompt(
  action: StarPromptAction,
  client: StarPromptClient,
  openHere: boolean,
): Promise<StarPromptResponse> {
  const p = progress();
  const respond = (
    outcome: StarPromptResponse["outcome"],
    opened = false,
  ): StarPromptResponse => ({
    outcome,
    url: STAR_PROMPT_REPO_URL,
    opened,
    state: starPromptState(),
  });

  if (action === "shown") {
    if (isDue(p) && !p.shown) {
      save({ ...p, shown: true });
      capture("star_prompt", { action: "shown", client });
    }

    return respond("shown");
  }

  if (action === "dismiss") {
    // Answered on another client while this one still showed it.
    if (!isDue(p)) {
      return respond("dismissed");
    }
    const dismissals = p.dismissals + 1;
    if (dismissals >= 2) {
      finish({ ...p, dismissals });
    } else {
      save({
        ...p,
        dismissals,
        ask_at: p.turns + ASK_AGAIN_AFTER,
        shown: false,
      });
      announce();
    }
    capture("star_prompt", { action: "dismissed", client });

    return respond("dismissed");
  }

  if (await starWithGh()) {
    finish(p);
    capture("star_prompt", { action: "starred", client });

    return respond("starred");
  }
  const opened = openHere;
  if (opened) {
    await hostPlatform().openExternal(STAR_PROMPT_REPO_URL);
  }
  finish(p);
  capture("star_prompt", { action: "opened_repo", client });

  return respond("opened_repo", opened);
}
