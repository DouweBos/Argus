/**
 * The window chrome's remembered state, per browser: which projects and
 * folders are folded in the sidebar, and whether the side panel is open and on which tab. Like
 * the Mac's `SidebarCollapse` and panel model, this is layout, not a screen,
 * so it lives beside the URL rather than in it.
 */

import { create } from "zustand";

export type SidePanelTab = "assistant" | "changes" | "device" | "terminal";

const COLLAPSED_KEY = "argus.web.sidebar.collapsed";
const COLLAPSED_FOLDERS_KEY = "argus.web.sidebar.collapsedFolders";
const PANEL_KEY = "argus.web.sidePanel";
const PANEL_WIDTH_KEY = "argus.web.sidePanel.width";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);

    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable: the choice lasts this visit
  }
}

interface PanelPref {
  open: boolean;
  tab: SidePanelTab;
}

interface ShellPrefs {
  collapsed: string[];
  /** Folder ids; a view preference of this browser, never the host's. */
  collapsedFolders: string[];
  panel: PanelPref;
  toggleCollapsed: (repoRoot: string) => void;
  toggleFolderCollapsed: (folderId: string) => void;
  setPanelOpen: (open: boolean) => void;
  setPanelTab: (tab: SidePanelTab) => void;
}

const isTab = (v: unknown): v is SidePanelTab =>
  v === "assistant" || v === "changes" || v === "device" || v === "terminal";

function readPanel(): PanelPref {
  const raw = read<Partial<PanelPref>>(PANEL_KEY, {});

  return { open: raw.open === true, tab: isTab(raw.tab) ? raw.tab : "device" };
}

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export const useShellPrefs = create<ShellPrefs>((set, get) => ({
  collapsed: read<string[]>(COLLAPSED_KEY, []),
  collapsedFolders: read<string[]>(COLLAPSED_FOLDERS_KEY, []),
  panel: readPanel(),
  toggleCollapsed: (repoRoot) => {
    const collapsed = toggled(get().collapsed, repoRoot);
    write(COLLAPSED_KEY, collapsed);
    set({ collapsed });
  },
  toggleFolderCollapsed: (folderId) => {
    const collapsedFolders = toggled(get().collapsedFolders, folderId);
    write(COLLAPSED_FOLDERS_KEY, collapsedFolders);
    set({ collapsedFolders });
  },
  setPanelOpen: (open) => {
    const panel = { ...get().panel, open };
    write(PANEL_KEY, panel);
    set({ panel });
  },
  setPanelTab: (tab) => {
    const panel = { open: true, tab };
    write(PANEL_KEY, panel);
    set({ panel });
  },
}));

export function loadPanelWidth(): number {
  const width = read<number>(PANEL_WIDTH_KEY, 380);

  return Number.isFinite(width) ? width : 380;
}

export function savePanelWidth(width: number): void {
  write(PANEL_WIDTH_KEY, Math.round(width));
}
