/**
 * The description card's Edit: the composer in place of the body, Save
 * confirmed naming the host, a failed save back in the editor.
 */

import type { RemotePullRequestDetail } from "@argus/remote-protocol";
import { type ReactNode, useState } from "react";
import { describeError, offersEdit } from "@argus/client-core";
import { Banner, Button, PullRequestComposer } from "@argus/peacock";
import { editPullRequestBody } from "../../../stores/pullRequestDetail";
import { renderPrMarkdown } from "./prParts";
import styles from "./PullRequestDetail.module.css";

interface DescriptionEdit {
  draft: string;
  saving: boolean;
  error: string | null;
}

export interface DescriptionEditor {
  /** Edit on the header strip; absent while editing or without permission. */
  action?: ReactNode;
  /** Takes the body's place while editing. */
  editor?: ReactNode;
  /** Runs the confirmed save. */
  save: () => void;
}

export function useDescriptionEditor(
  detail: RemotePullRequestDetail | undefined,
  hasControl: boolean,
  onConfirm: () => void,
): DescriptionEditor {
  const [edit, setEdit] = useState<DescriptionEdit | null>(null);

  const save = () => {
    if (!edit || !detail) {
      return;
    }
    setEdit({ ...edit, saving: true, error: null });
    editPullRequestBody(detail.repo, detail.number, edit.draft)
      .then(() => setEdit(null))
      .catch((err: unknown) =>
        setEdit((e) => e && { ...e, saving: false, error: describeError(err) }),
      );
  };

  if (!detail || !offersEdit(detail, hasControl)) {
    return { save };
  }
  if (!edit) {
    return {
      save,
      action: (
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            setEdit({ draft: detail.body, saving: false, error: null })
          }
        >
          Edit
        </Button>
      ),
    };
  }

  return {
    save,
    editor: (
      <div className={styles.descriptionEditor}>
        {edit.error && <Banner tone="error">{edit.error}</Banner>}
        <PullRequestComposer
          draft={edit.draft}
          onDraftChange={(draft) => setEdit({ ...edit, draft })}
          renderPreview={renderPrMarkdown}
          onComment={onConfirm}
          submitLabel="Save"
          busyLabel="Saving"
          placeholder="Describe this pull request"
          allowEmpty
          rows={14}
          closeLabel="Cancel"
          onClose={() => setEdit(null)}
          busy={edit.saving}
        />
      </div>
    ),
  };
}
