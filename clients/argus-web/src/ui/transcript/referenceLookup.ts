/** What a reference card needs besides its data: its fallback label, how it opens, and a one-shot load. */

import { useEffect, useState } from "react";
import {
  ciRunGitHubUrl,
  entityReference,
  type EntityReference,
  parseEntityLink,
  referenceKey,
} from "@argus/client-core";
import { appNavigate } from "../../routing/router";
import { screenFromPath } from "../../routing/screens";
import { useConnectionStore } from "../../stores/connection";
import { capture } from "../../telemetry/telemetry";

type Of<K extends EntityReference["kind"]> = Extract<
  EntityReference,
  { kind: K }
>;

/** What every reference card is handed. */
export interface ReferenceCardProps<K extends EntityReference["kind"]> {
  reference: Of<K>;
  /** The link's own text: the label a gone card shows. */
  label: string;
}

const LINK = /(?<!!)\[([^\]\n]*)\]\((argus:\/\/[^)\s]+)\)/gi;

/** Each reference's first link text, keyed by `referenceKey`. */
export function referenceLabels(markdown: string): Map<string, string> {
  const labels = new Map<string, string>();
  for (const match of markdown.matchAll(LINK)) {
    const link = parseEntityLink(match[2]);
    const ref = link ? entityReference(link) : null;
    const label = match[1].trim();
    if (ref && label && !labels.has(referenceKey(ref))) {
      labels.set(referenceKey(ref), label);
    }
  }

  return labels;
}

/** What a reference is called when nothing better is known. */
export function fallbackLabel(ref: EntityReference): string {
  switch (ref.kind) {
    case "agent":
      return "Agent";
    case "session":
      return "Session";
    case "proposal":
      return "Proposal";
    case "pullRequest":
      return `#${ref.number}`;
    case "issue":
      return ref.identifier;
    case "run":
      return "Run";
    case "ciRun":
      return `Actions run ${ref.runId}`;
  }
}

const TELEMETRY_KIND = {
  agent: "agent",
  session: "session",
  proposal: "proposal",
  pullRequest: "pull_request",
  issue: "issue",
  run: "run",
  ciRun: "ci_run",
} as const;

/** Opens the thing's screen, like its pill does. */
export function openReference(ref: EntityReference): void {
  capture("web_reference_card_opened", { kind: TELEMETRY_KIND[ref.kind] });
  if (ref.kind === "ciRun") {
    // No Actions view on the web: the run opens on GitHub.
    const url = ciRunGitHubUrl(ref.repo, ref.runId);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }

    return;
  }
  appNavigate(screenFromPath(ref.path));
}

/**
 * Asks the computer once for something the stores don't hold yet. True once
 * that ask has settled, so a card still missing then is gone. `load` must be
 * stable (module-level), keyed by `key`.
 */
export function useLoadOnce(
  needed: boolean,
  key: string,
  load: (key: string) => Promise<unknown>,
): boolean {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const [tried, setTried] = useState<string | null>(null);

  useEffect(() => {
    if (!needed || !ready || tried === key) {
      return;
    }
    let live = true;
    load(key)
      .catch(() => {})
      .finally(() => {
        if (live) {
          setTried(key);
        }
      });

    return () => {
      live = false;
    };
  }, [needed, ready, tried, key, load]);

  return tried === key;
}
