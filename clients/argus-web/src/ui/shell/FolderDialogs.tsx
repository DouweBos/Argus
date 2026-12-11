/** Naming a sidebar folder, and confirming one's deletion. */

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogFooter,
  Input,
} from "@argus/peacock";

export function FolderNameDialog({
  title,
  confirmLabel,
  initial = "",
  onCancel,
  onSave,
}: {
  title: string;
  confirmLabel: string;
  initial?: string;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const trimmed = name.trim();
  const save = () => {
    if (trimmed) {
      onSave(trimmed);
    }
  };

  return (
    <Dialog title={title} titleId="aw-folder-name" onClose={onCancel}>
      <DialogBody>
        <Input
          autoFocus
          aria-label="Folder name"
          placeholder="Clients"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              save();
            }
          }}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!trimmed} variant="primary" onClick={save}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

export function DeleteFolderDialog({
  name,
  count,
  subfolders,
  parentName,
  onCancel,
  onConfirm,
}: {
  name: string;
  /** Projects directly in it. */
  count: number;
  subfolders: number;
  /** The folder it sits in; null at the top level. */
  parentName: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const parts = [
    count === 1 ? "its project" : count > 1 ? `its ${count} projects` : null,
    subfolders === 1
      ? "its folder"
      : subfolders > 1
        ? `its ${subfolders} folders`
        : null,
  ].filter(Boolean);
  const moved = parts.join(" and ");
  const where = parentName ? `into “${parentName}”` : "back to the top level";
  const body =
    parts.length === 0
      ? "The folder is empty."
      : `${moved.charAt(0).toUpperCase()}${moved.slice(1)} ${
          count + subfolders === 1 ? "moves" : "move"
        } ${where} and ${count + subfolders === 1 ? "stays" : "stay"} in your list.`;

  return (
    <ConfirmDialog
      destructive
      confirmLabel="Delete Folder"
      title={`Delete “${name}”?`}
      titleId="aw-folder-delete"
      onCancel={onCancel}
      onConfirm={onConfirm}
    >
      {body}
    </ConfirmDialog>
  );
}
