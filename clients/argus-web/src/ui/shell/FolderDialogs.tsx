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
  onCancel,
  onConfirm,
}: {
  name: string;
  count: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const body =
    count === 0
      ? "The folder is empty."
      : count === 1
        ? "Its project moves back to the top level and stays in your list."
        : `Its ${count} projects move back to the top level and stay in your list.`;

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
