/** Just enough shell parsing for the guards: segments, words, wrappers. */

/** Wrappers whose quoted argument is itself a command. */
export const COMMAND_WRAPPERS = new Set([
  "bash",
  "command",
  "dash",
  "env",
  "nohup",
  "sh",
  "sudo",
  "time",
  "xargs",
  "zsh",
]);

/** `git` flags that swallow the token after them. */
export const GIT_VALUE_FLAGS = new Set([
  "-C",
  "-c",
  "--exec-path",
  "--git-dir",
  "--work-tree",
]);

export function basename(word: string): string {
  const cut = word.lastIndexOf("/");

  return cut === -1 ? word : word.slice(cut + 1);
}

/** Split on shell separators. Quotes are ignored on purpose — over-splitting
 * only makes the scan see more candidate commands, never fewer. */
export function splitSegments(command: string): string[] {
  return command
    .split(/\|\||&&|[\n;|&]/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function tokenize(segment: string): string[] {
  const out: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (const ch of segment) {
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch) || ch === "(" || ch === ")") {
      if (current) {
        out.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current) {
    out.push(current);
  }

  return out;
}

/** Drop leading `FOO=bar` assignments so `GIT_DIR=x git push` still resolves. */
export function stripAssignments(words: string[]): string[] {
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]!)) {
    i += 1;
  }

  return words.slice(i);
}

/** The subcommand of a `git` invocation, skipping its global flags. */
export function gitSubcommand(words: string[]): string | null {
  let i = 1;
  while (i < words.length) {
    const word = words[i]!;
    if (!word.startsWith("-")) {
      return word;
    }
    i += GIT_VALUE_FLAGS.has(word) ? 2 : 1;
  }

  return null;
}

/** The bare (non-flag) words of a `gh` invocation, in order. */
export function ghWords(words: string[]): string[] {
  return words.slice(1).filter((w) => !w.startsWith("-"));
}

/**
 * The bodies of `$(...)` and backtick substitutions. They run a command of
 * their own, which neither `splitSegments` nor `tokenize` surfaces — without
 * this, `echo $(rm -rf x)` reads as a harmless `echo`.
 */
export function commandSubstitutions(command: string): string[] {
  const found: string[] = [];

  for (let i = 0; i < command.length; i += 1) {
    if (command[i] === "`") {
      const end = command.indexOf("`", i + 1);
      if (end === -1) {
        break;
      }
      found.push(command.slice(i + 1, end));
      i = end;
      continue;
    }
    if (command[i] !== "$" || command[i + 1] !== "(") {
      continue;
    }
    let depth = 0;
    for (let j = i + 1; j < command.length; j += 1) {
      if (command[j] === "(") {
        depth += 1;
      } else if (command[j] === ")") {
        depth -= 1;
        if (depth === 0) {
          found.push(command.slice(i + 2, j));
          i = j;
          break;
        }
      }
    }
  }

  return found;
}
