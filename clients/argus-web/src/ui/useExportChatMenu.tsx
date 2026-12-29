/**
 * Export Chat's format menu (Markdown / JSON), opened under whatever was
 * clicked; picking one downloads the file. Failures land in the notifications log.
 */

import { type MouseEvent, type ReactNode, useState } from "react";
import { ContextMenu, type ContextMenuPosition, Icons } from "@argus/peacock";
import {
  type ChatExportFormat,
  type ChatExportTarget,
  useChatsStore,
} from "../stores/chats";

const GAP = 4;

export function useExportChatMenu(target: ChatExportTarget | null): {
  /** Spread on the trigger: opens and closes the menu. */
  trigger: {
    onClick: (event: MouseEvent<HTMLElement>) => void;
    onMouseDown: (event: MouseEvent<HTMLElement>) => void;
  };
  menu: ReactNode;
} {
  const exportChat = useChatsStore((s) => s.exportChat);
  const [position, setPosition] = useState<ContextMenuPosition | null>(null);

  const toggle = (event: MouseEvent<HTMLElement>) => {
    if (position) {
      setPosition(null);

      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setPosition({ x: rect.left, y: rect.bottom + GAP });
  };
  const pick = (format: ChatExportFormat) => {
    if (target) {
      exportChat(target, format).catch(() => {});
    }
  };

  const menu = position && target && (
    <ContextMenu
      items={[
        {
          icon: <Icons.FileIcon size={12} />,
          label: "Markdown",
          onClick: () => pick("markdown"),
        },
        {
          icon: <Icons.CodeIcon size={12} />,
          label: "JSON",
          onClick: () => pick("json"),
        },
      ]}
      position={position}
      onClose={() => setPosition(null)}
    />
  );

  return {
    trigger: {
      onClick: toggle,
      // The menu's outside-press dismissal would beat the click that closes it.
      onMouseDown: (event) => {
        if (position) {
          event.stopPropagation();
        }
      },
    },
    menu,
  };
}
