/**
 * A message's right-click menu: its own actions first, then the link under
 * the pointer, then the selected text, as the Mac's menu lists them.
 */

import { type MouseEvent, useState } from "react";
import { ContextMenu, type ContextMenuItem } from "@argus/peacock";

const copy = (text: string) =>
  void navigator.clipboard?.writeText(text).catch(() => {});

/** Open Link and Copy Link for a web link under the pointer inside `root`. */
export function linkMenuItems(
  target: EventTarget | null,
  root: Element,
): ContextMenuItem[] {
  const link =
    target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || !root.contains(link) || !/^https?:/i.test(link.href)) {
    return [];
  }

  return [
    {
      label: "Open Link",
      onClick: () => window.open(link.href, "_blank", "noopener,noreferrer"),
    },
    { label: "Copy Link", onClick: () => copy(link.href) },
  ];
}

/** Copy for text selected inside `root`. */
export function selectionMenuItems(
  selection: Selection | null,
  root: Element,
): ContextMenuItem[] {
  const text = selection?.toString() ?? "";
  if (!text.trim() || !selection?.anchorNode || !root.contains(selection.anchorNode)) {
    return [];
  }

  return [{ label: "Copy", onClick: () => copy(text) }];
}

/** The non-empty groups, a separator between each. */
export function joinMenuGroups(groups: ContextMenuItem[][]): ContextMenuItem[] {
  return groups
    .filter((group) => group.length > 0)
    .flatMap((group, i) => (i === 0 ? group : [{ separator: true as const }, ...group]));
}

/** Opens on right-click when there's something to offer; otherwise the browser's own menu shows. */
export function useMessageContextMenu(actions: ContextMenuItem[]) {
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    items: ContextMenuItem[];
  } | null>(null);

  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    const items = joinMenuGroups([
      actions,
      linkMenuItems(e.target, e.currentTarget),
      selectionMenuItems(window.getSelection(), e.currentTarget),
    ]);
    if (items.length === 0) {
      return;
    }
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items });
  };

  const element = menu && (
    <ContextMenu
      items={menu.items}
      position={{ x: menu.x, y: menu.y }}
      onClose={() => setMenu(null)}
    />
  );

  return { onContextMenu, element };
}
