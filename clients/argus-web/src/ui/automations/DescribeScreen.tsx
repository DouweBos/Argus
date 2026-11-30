/**
 * `/automations/describe`: a sentence in, a draft automation out, reviewed
 * right underneath, saved paused. Drafting spends the computer's Claude
 * account, so it needs control.
 */

import type { RemoteAutomationDetail } from "@argus/remote-protocol";
import { DescribeAutomationView, EmptyState, Icons } from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { useAutomationsStore } from "../../stores/automations";
import { useConnectionStore } from "../../stores/connection";

/** The describe form, saving through `onSaved` with the new automation's id. */
export function DescribeAutomation({
  onSaved,
}: {
  onSaved: (automationId: string) => Promise<void> | void;
}) {
  const store = useAutomationsStore.getState;

  return (
    <DescribeAutomationView
      onCreate={async (draft: RemoteAutomationDetail) =>
        onSaved(await store().save(null, draft))
      }
      onDraft={(description, regenerating) =>
        store().draft(description, regenerating)
      }
    />
  );
}

export function DescribeScreen() {
  const hasControl = useConnectionStore((s) => s.hasControl());

  if (!hasControl) {
    return (
      <EmptyState
        body="Drafting an automation spends this computer's Claude account, so it needs control. Pair again with control to describe one."
        icon={<Icons.SparklesIcon size={18} />}
        title="Needs control"
      />
    );
  }

  return (
    <div className="aw-automations">
      <DescribeAutomation
        // Replace the describe step: Back from the new automation is the list.
        onSaved={(id) =>
          appNavigate({ name: "automation", automationId: id }, { replace: true })
        }
      />
    </div>
  );
}
