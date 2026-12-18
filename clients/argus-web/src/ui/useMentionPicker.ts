/**
 * @-mention picker logic ported from the desktop's `useMentionPicker`, wired to
 * the remote gateway (sessions.files / sessions.resolve_mention_path /
 * teammates.list) via the stores instead of the desktop IPC. Search mode lists
 * matching teammates, then the session's files; browse mode (a query with
 * `/`, `~`, or `.`) lists a directory. The rules are in `mentionPicker.ts`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MentionPickerItem } from "@argus/peacock";
import { useFilesStore } from "../stores/files";
import {
  applyItem,
  detectMention,
  directoriesOf,
  headerFor,
  isBrowseQuery,
  type MentionContext,
  scoreMatch,
  searchItems,
  splitBrowseQuery,
} from "./mentionPicker";
import { useMentionableTeammates } from "./teammates/useMentionableTeammates";

// Re-export so callers keep importing the row shape from the hook they use.
export type { MentionPickerItem };

/** Teammates need no session: the Assistant's composer mentions them too. */
export function useMentionPicker(sessionId: string | undefined) {
  const listFiles = useFilesStore((s) => s.listFiles);
  const resolveMentionPath = useFilesStore((s) => s.resolveMentionPath);
  const teammates = useMentionableTeammates();
  const [sessionFiles, setSessionFiles] = useState<string[]>([]);
  const [mentionContext, setMentionContext] = useState<MentionContext | null>(
    null,
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [browseState, setBrowseState] = useState<{
    dirPath: string;
    entries: MentionPickerItem[];
  }>({ dirPath: "", entries: [] });
  const browseRequestRef = useRef(0);

  const sessionDirs = useMemo(() => directoriesOf(sessionFiles), [sessionFiles]);
  const handles = useMemo(
    () => new Set(teammates.map((t) => t.handle)),
    [teammates],
  );

  useEffect(() => {
    if (!sessionId) {
      return;
    }
    listFiles(sessionId)
      .then(setSessionFiles)
      .catch(() => setSessionFiles([]));
  }, [sessionId, listFiles]);

  useEffect(() => {
    if (!mentionContext || !sessionId || !isBrowseQuery(mentionContext.query)) {
      return;
    }
    const { dirPath } = splitBrowseQuery(mentionContext.query);
    if (browseState.dirPath === dirPath) {
      return;
    }
    const requestId = ++browseRequestRef.current;
    resolveMentionPath(sessionId, dirPath)
      .then((result) => {
        if (requestId !== browseRequestRef.current) {
          return;
        }
        const linkItem: MentionPickerItem = {
          display: dirPath.replace(/\/+$/, "") || "/",
          isDir: true,
          isLinkAction: true,
        };
        const entryItems: MentionPickerItem[] = result.entries.map((e) => ({
          display: e.name,
          isDir: e.is_dir,
        }));
        setBrowseState({ dirPath, entries: [linkItem, ...entryItems] });
      })
      .catch(() => {
        if (requestId === browseRequestRef.current) {
          setBrowseState({ dirPath, entries: [] });
        }
      });
  }, [mentionContext, sessionId, browseState.dirPath, resolveMentionPath]);

  const items = useMemo((): MentionPickerItem[] => {
    if (!mentionContext) {
      return [];
    }
    if (isBrowseQuery(mentionContext.query)) {
      const { dirPath, filter } = splitBrowseQuery(mentionContext.query);
      if (browseState.dirPath !== dirPath) {
        return [];
      }
      if (!filter) {
        return browseState.entries;
      }

      return browseState.entries
        .filter(
          (e) => e.isLinkAction || e.display.toLowerCase().includes(filter),
        )
        .sort((a, b) => {
          if (a.isLinkAction !== b.isLinkAction) {
            return a.isLinkAction ? -1 : 1;
          }

          return scoreMatch(b.display, filter) - scoreMatch(a.display, filter);
        });
    }

    return searchItems(
      sessionFiles,
      sessionDirs,
      teammates,
      mentionContext.query,
    );
  }, [mentionContext, browseState, sessionFiles, sessionDirs, teammates]);

  const updateMentions = useCallback((textarea: HTMLTextAreaElement | null) => {
    if (!textarea) {
      setMentionContext(null);

      return;
    }
    const ctx = detectMention(
      textarea.value,
      textarea.selectionStart ?? textarea.value.length,
    );
    if (!ctx) {
      setMentionContext(null);

      return;
    }
    setMentionContext(ctx);
    setSelectedIndex(0);
  }, []);

  const selectItem = useCallback(
    (textarea: HTMLTextAreaElement | null, index: number) => {
      const item = items[index];
      if (!textarea || !mentionContext || !item) {
        return;
      }
      const edit = applyItem(item, mentionContext, textarea.value, handles);
      textarea.value = edit.text;
      textarea.selectionStart = edit.caret;
      textarea.selectionEnd = edit.caret;
      textarea.focus();
      if (edit.drillsIn) {
        setMentionContext({
          query: edit.text.slice(mentionContext.startIndex + 1, edit.caret),
          startIndex: mentionContext.startIndex,
        });
        setSelectedIndex(0);
      } else {
        setMentionContext(null);
      }
    },
    [items, mentionContext, handles],
  );

  const dismissMention = useCallback(() => setMentionContext(null), []);

  const headerText = useMemo(
    () => headerFor(mentionContext, items),
    [mentionContext, items],
  );

  return {
    mentionContext,
    items,
    selectedIndex,
    setSelectedIndex,
    updateMentions,
    selectItem,
    dismissMention,
    headerText,
    hasTeammates: teammates.length > 0,
  };
}
