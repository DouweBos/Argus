/**
 * The confirm for a `delete_paths` proposal: asks the host to measure every
 * path first, so the sizes and refusals are current, then deletes on confirm.
 */

import { useEffect, useState } from "react";
import type { DeletePathsPreview } from "@argus/remote-protocol";
import { describeError } from "@argus/client-core";
import { DeletePathsDialog } from "@argus/peacock";
import { useProposalsStore } from "../../stores/proposals";

export function DeletePathsConfirm({
  confirmLabel,
  onClose,
  proposalId,
}: {
  confirmLabel: string;
  onClose: () => void;
  proposalId: string;
}) {
  const [preview, setPreview] = useState<DeletePathsPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let live = true;
    useProposalsStore
      .getState()
      .previewCleanup(proposalId)
      .then((p) => live && setPreview(p))
      .catch((err: unknown) => live && setError(describeError(err)));

    return () => {
      live = false;
    };
  }, [proposalId]);

  const confirm = async () => {
    setDeleting(true);
    setError(null);
    try {
      await useProposalsStore.getState().deletePaths(proposalId);
      onClose();
    } catch (err) {
      setError(describeError(err));
      setDeleting(false);
    }
  };

  return (
    <DeletePathsDialog
      confirmLabel={confirmLabel}
      deleting={deleting}
      error={error}
      preview={preview}
      onCancel={onClose}
      onConfirm={() => void confirm()}
    />
  );
}
