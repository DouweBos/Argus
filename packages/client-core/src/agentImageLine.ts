/**
 * Images an agent shows in its own message: a line that is nothing but
 * `![alt](/absolute/path.png)` images. Anything else (an image mid-sentence,
 * a web or relative URL) stays text, so a message can't make the app fetch
 * from a server. The TS twin of ArgusKit's and `:kit`'s `AgentImageLine`.
 */

export interface AgentImage {
  alt: string;
  path: string;
}

const IMAGE =
  /!\[([^\]]*)\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+"[^"]*")?\s*\)/y;

/** `/…` (not a protocol-relative `//…`) on macOS and Linux, `C:\…` or `C:/…` on Windows. */
export function isAbsoluteLocalPath(target: string): boolean {
  return (
    (target.startsWith("/") && !target.startsWith("//")) ||
    /^[A-Za-z]:[\\/]/.test(target)
  );
}

/** The images when the line is only local-path images; null otherwise. */
export function parseAgentImageLine(line: string): AgentImage[] | null {
  const images: AgentImage[] = [];
  let i = 0;
  const text = line.trim();
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i] as string)) {
      i++;
    }
    if (i >= text.length) {
      break;
    }
    IMAGE.lastIndex = i;
    const match = IMAGE.exec(text);
    if (!match) {
      return null;
    }
    const path = (match[2] ?? match[3] ?? "").trim();
    if (!isAbsoluteLocalPath(path)) {
      return null;
    }
    images.push({ alt: match[1] ?? "", path });
    i = IMAGE.lastIndex;
  }

  return images.length > 0 ? images : null;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

/** Each line with whether it sits inside a fenced code block. */
function linesOutsideFences(text: string): { line: string; code: boolean }[] {
  let fence: string | null = null;

  return text.split("\n").map((line) => {
    const open = FENCE.exec(line)?.[1];
    if (fence) {
      if (open && open[0] === fence[0] && open.length >= fence.length) {
        fence = null;
      }

      return { line, code: true };
    }
    if (open) {
      fence = open;

      return { line, code: true };
    }

    return { line, code: false };
  });
}

/**
 * The text with every image line made its own paragraph, so a markdown
 * renderer hands it over alone. Fenced code is left as written.
 */
export function isolateAgentImageLines(text: string): string {
  const out: string[] = [];
  for (const { line, code } of linesOutsideFences(text)) {
    if (!code && parseAgentImageLine(line)) {
      if (out.length > 0 && out[out.length - 1]?.trim() !== "") {
        out.push("");
      }
      out.push(line.trim(), "");
    } else {
      out.push(line);
    }
  }

  return out.join("\n");
}

/** Every image a message's lines show, in order: what its viewer pages across. */
export function agentImagesIn(texts: readonly string[]): AgentImage[] {
  return texts.flatMap((text) =>
    linesOutsideFences(text).flatMap(({ line, code }) =>
      code ? [] : (parseAgentImageLine(line) ?? []),
    ),
  );
}
