/** `search_docs`: the doc sections that best match a question. */

import fs from "node:fs";
import path from "node:path";
import { docsDir } from "../../lib/docsDir";

export interface DocHit {
  file: string;
  heading: string;
  snippet: string;
}

interface DocSection {
  file: string;
  heading: string;
  text: string;
}

const SNIPPET_CHARS = 400;

function sections(dir: string): DocSection[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }

  return files.flatMap((file) => {
    const full = path.join(dir, file);
    const out: DocSection[] = [];
    let heading = file;
    let lines: string[] = [];
    const flush = () => {
      if (lines.some((l) => l.trim())) {
        out.push({ file: full, heading, text: lines.join("\n").trim() });
      }
      lines = [];
    };
    for (const line of fs.readFileSync(full, "utf8").split("\n")) {
      const match = /^#{1,4}\s+(.+)$/.exec(line);
      if (match) {
        flush();
        heading = match[1].trim();
      } else {
        lines.push(line);
      }
    }
    flush();

    return out;
  });
}

function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length > 2);
}

/** Up to `limit` sections, a heading match counting more than the body. */
export function searchDocs(
  query: string,
  limit = 5,
  dir = docsDir(),
): DocHit[] {
  const wanted = terms(query);
  if (wanted.length === 0) {
    return [];
  }

  return sections(dir)
    .map((s) => {
      const heading = s.heading.toLowerCase();
      const body = s.text.toLowerCase();
      const score = wanted.reduce(
        (sum, t) =>
          sum +
          (heading.includes(t) ? 3 : 0) +
          Math.min(body.split(t).length - 1, 5),
        0,
      );

      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ s }) => ({
      file: s.file,
      heading: s.heading,
      snippet: snippetOf(s.text, wanted),
    }));
}

function snippetOf(text: string, wanted: string[]): string {
  const lower = text.toLowerCase();
  const hits = wanted.map((t) => lower.indexOf(t)).filter((i) => i >= 0);
  const at = hits.length ? Math.max(0, Math.min(...hits) - 80) : 0;
  const snippet = text.slice(at, at + SNIPPET_CHARS).replace(/\s+/g, " ");

  return `${at > 0 ? "…" : ""}${snippet}${at + SNIPPET_CHARS < text.length ? "…" : ""}`;
}
