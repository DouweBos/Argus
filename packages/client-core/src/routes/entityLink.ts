/**
 * `argus://` links in chat, which clients draw as pills: the kind of thing a
 * route points at, as `EntityLink` in ArgusCore and Android's `:core` read it.
 */

export type EntityLinkKind =
  | "agent"
  | "assistant"
  | "automation"
  | "blueprint"
  | "device"
  | "inbox"
  | "issue"
  | "proposal"
  | "pullRequest"
  | "run"
  | "screen"
  | "session"
  | "settings"
  | "teammate"
  | "usage";

export interface EntityLink {
  /** The routing doc's path, query included. */
  path: string;
  kind: EntityLinkKind;
}

const SCREENS = new Set([
  "",
  "compare",
  "design",
  "notifications",
  "projects",
  "runtimes",
  "skills",
]);

function kindOf(parts: string[]): EntityLinkKind | null {
  const [head, second, third, fourth] = parts;
  switch (head) {
    case "sessions":
      if (second === "archived") {
        return "screen";
      }

      return second && third === "agents" && fourth ? "agent" : "session";
    case "automations":
      if (second === "quick") {
        return third === "runs" && fourth ? "run" : "screen";
      }

      return third === "runs" && fourth ? "run" : "automation";
    case "agents":
      return "agent";
    case "teammates":
      return "teammate";
    case "assistant":
      return "assistant";
    case "pull-requests":
      return "pullRequest";
    case "issues":
      return "issue";
    case "inbox":
      return second === "proposals" && third ? "proposal" : "inbox";
    case "blueprints":
      return "blueprint";
    case "devices":
      return "device";
    case "usage":
      return "usage";
    case "settings":
      return "settings";
    default:
      return SCREENS.has(head ?? "") ? "screen" : null;
  }
}

/** Null for anything but an `argus://` link to a known route. */
export function parseEntityLink(url: string): EntityLink | null {
  const match = /^argus:\/\/(.*)$/i.exec(url.trim());
  if (!match) {
    return null;
  }
  const path = `/${match[1].replace(/^\/+/, "")}`;
  const parts = path
    .split(/[?#]/, 1)[0]
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  const kind = kindOf(parts);

  return kind ? { path, kind } : null;
}
