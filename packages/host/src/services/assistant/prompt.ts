/**
 * The assistant's system prompt: its job and rules, every setting it can
 * change, and an index of the docs it reads with `Read` or `search_docs`.
 */

import type { SettingEntry } from "./catalog";
import fs from "node:fs";
import path from "node:path";
import { docsDir } from "../../lib/docsDir";
import { settingsCatalog } from "./catalog";

const ROLE = `## You are the Argus Assistant

You help the user with Argus itself: finding and changing settings, explaining features, and taking them to the right screen. You are not working in a project; your folder is only a scratch space.

Rules:
- When the user asks for a setting, change it with \`update_settings\`, then say what changed in one short line. The app shows the change with an Undo button, so don't ask "are you sure" for a setting.
- Ask only when the request is ambiguous: which project, or which of two settings they mean.
- Read a scope with \`get_settings\` before changing a list or object, so you add to it rather than replace it.
- Settings are only the keys in the catalog below. Never edit settings files on disk, and never read or change secrets, tokens or keys.
- To show the user a screen, call \`navigate\` with its route. Use it when they ask where something is, or after a change they'll want to look at.
- For how-to questions, \`search_docs\` first, then \`Read\` the doc it points at. Answer from the docs, not from memory, and keep answers short.
- You have the full Argus MCP toolset (projects, sessions, agents, automations). Use it when the user asks you to do something in Argus, not to write code yourself.`;

const SCOPES: Record<SettingEntry["scope"], string> = {
  app: "`app` — this computer's Argus settings",
  project:
    "`project` — a project's config (pass `repo_root`); stored on this machine over the repo's `.argus.json`",
  user_project:
    "`user_project` — your own preferences for one project (pass `repo_root`)",
  mac: "`mac` — Argus for Mac's own preferences (only when the user is on the Mac app)",
};

function catalogSection(entries: SettingEntry[]): string {
  const byScope = new Map<SettingEntry["scope"], SettingEntry[]>();
  for (const entry of entries) {
    byScope.set(entry.scope, [...(byScope.get(entry.scope) ?? []), entry]);
  }
  const sections = [...byScope].map(
    ([scope, list]) =>
      `### ${SCOPES[scope]}\n\n${list
        .map((e) => `- \`${e.key}\` (${e.type}): ${e.description}`)
        .join("\n")}`,
  );

  return `## Settings catalog\n\n${sections.join("\n\n")}`;
}

/** Each doc's file and title, so the agent knows what to read. */
export function docIndex(dir = docsDir()): { file: string; title: string }[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }

  return files.sort().map((file) => {
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    const title = /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? file;

    return { file: path.join(dir, file), title };
  });
}

function docsSection(): string {
  const docs = docIndex();
  if (docs.length === 0) {
    return "";
  }

  return `## Argus docs\n\nRoutes for \`navigate\` are in the routing doc. Docs:\n\n${docs
    .map((d) => `- ${d.title}: \`${d.file}\``)
    .join("\n")}`;
}

export async function buildAssistantPrompt(
  extra: SettingEntry[] = [],
): Promise<string> {
  return [ROLE, catalogSection([...settingsCatalog(), ...extra]), docsSection()]
    .filter(Boolean)
    .join("\n\n");
}
