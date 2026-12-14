import type { ImageEditorTool } from "@argus/peacock";
import { useEffect, useRef } from "react";

const TOOL_KEYS: Record<string, ImageEditorTool> = {
  c: "crop",
  p: "pin",
  b: "box",
  a: "arrow",
  d: "draw",
  r: "redact",
};

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName))
  );
}

/**
 * C, P, B, A, D and R pick a tool outside a note; Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z
 * undo and redo unless a note keeps its own text undo; Return applies a crop;
 * Cmd/Ctrl+Return is Done.
 */
export function useEditorShortcuts(handlers: {
  tool: ImageEditorTool;
  setTool: (tool: ImageEditorTool) => void;
  undo: () => void;
  redo: () => void;
  done: () => void;
}) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) {
        return;
      }
      const h = latest.current;
      const mod = e.metaKey || e.ctrlKey;
      const typing = isTyping(e.target);
      if (e.key === "Enter" && mod) {
        e.preventDefault();
        h.done();
      } else if (mod && !e.altKey && e.key.toLowerCase() === "z") {
        if (typing) {
          return;
        }
        e.preventDefault();
        if (e.shiftKey) {
          h.redo();
        } else {
          h.undo();
        }
      } else if (typing || mod || e.altKey) {
        return;
      } else if (e.key === "Enter" && h.tool === "crop") {
        e.preventDefault();
        h.setTool("pin");
      } else if (!e.shiftKey && TOOL_KEYS[e.key.toLowerCase()]) {
        e.preventDefault();
        h.setTool(TOOL_KEYS[e.key.toLowerCase()]!);
      }
    };
    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
