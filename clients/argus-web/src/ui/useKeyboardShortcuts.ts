/**
 * Hardware-keyboard shortcuts — an iPad with a Magic Keyboard is a common way
 * to drive this. A trimmed mirror of the desktop's set; only the ones that make
 * sense without the desktop's panels.
 */

import { useEffect } from "react";
import type { ShortcutCheatsheetEntry } from "@argus/peacock";

interface Options {
  back: () => void;
  /** Open the cheatsheet listing everything below. */
  onShowShortcuts: () => void;
  /** Absent on narrow layouts, where there is no sidebar to toggle. */
  onToggleSidebar?: () => void;
  /** Absent when the screen belongs to no session. */
  onQuickOpen?: () => void;
  onSearchFiles?: () => void;
  /** Absent on a device that may only watch, which can't talk to the assistant. */
  onAssistant?: () => void;
}

/** What `Cmd+/` lists — the same set this hook binds. Ids are the Mac catalog's (spec/shortcuts.md), or `web.*`. */
export const WEB_SHORTCUTS: readonly ShortcutCheatsheetEntry[] = [
  {
    id: "go.back",
    label: "Back",
    combo: "Cmd+[",
    contexts: ["global"],
    scopes: ["project", "session"],
  },
  {
    id: "go.forward",
    label: "Forward",
    combo: "Cmd+]",
    contexts: ["global"],
    scopes: ["project", "session"],
  },
  {
    id: "web.toggle-sidebar",
    label: "Toggle sidebar",
    combo: "Cmd+\\",
    contexts: ["global"],
    scopes: ["project", "session"],
  },
  {
    id: "agent.focus-composer",
    label: "Focus the message box",
    combo: "Cmd+K",
    contexts: ["global"],
    scopes: ["session"],
  },
  {
    id: "code.go-to-file",
    label: "Open a file",
    combo: "Cmd+P",
    contexts: ["global"],
    scopes: ["session"],
  },
  {
    id: "code.find-in-files",
    label: "Search in files",
    combo: "Cmd+Shift+F",
    contexts: ["global"],
    scopes: ["session"],
  },
  {
    id: "app.assistant",
    label: "Argus Assistant",
    combo: "Alt+A",
    contexts: ["global"],
    scopes: ["project", "session"],
  },
  {
    id: "web.shortcuts",
    label: "Show shortcuts",
    combo: "Cmd+/",
    contexts: ["global"],
    scopes: ["project", "session"],
  },
];

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement
  );
}

export function useKeyboardShortcuts({
  back,
  onShowShortcuts,
  onToggleSidebar,
  onQuickOpen,
  onSearchFiles,
  onAssistant,
}: Options): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isAssistantChord(e) && onAssistant) {
        e.preventDefault();
        onAssistant();

        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey) {
        return;
      }
      const key = e.key.toLowerCase();

      if (key === "p" && !e.shiftKey && onQuickOpen) {
        e.preventDefault();
        onQuickOpen();
      } else if (key === "f" && e.shiftKey && onSearchFiles) {
        e.preventDefault();
        onSearchFiles();
      } else if (e.key === "[") {
        e.preventDefault();
        back();
      } else if (e.key === "]") {
        e.preventDefault();
        window.history.forward();
      } else if (e.key === "\\" && onToggleSidebar) {
        e.preventDefault();
        onToggleSidebar();
      } else if (e.key === "k" && !isTypingTarget(e.target)) {
        e.preventDefault();
        document
          .querySelector<HTMLTextAreaElement>(".aw-chat-dock textarea")
          ?.focus();
      } else if (e.key === "/") {
        e.preventDefault();
        onShowShortcuts();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    back,
    onShowShortcuts,
    onToggleSidebar,
    onQuickOpen,
    onSearchFiles,
    onAssistant,
  ]);
}

/** Alt+A. On a Mac it types "å" in a field, which stays the user's to type. */
function isAssistantChord(e: KeyboardEvent): boolean {
  if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.code !== "KeyA") {
    return false;
  }

  return e.key.toLowerCase() === "a" || !isTypingTarget(e.target);
}
