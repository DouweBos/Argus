import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { parseDiff } from "../../lib/diff";
import { FileDiffCard } from "../FileDiffCard/FileDiffCard";
import { DiffLineComment, DiffLineCommentForm } from "./DiffLineComment";

const meta: Meta<typeof DiffLineComment> = {
  title: "Components/DiffLineComment",
  component: DiffLineComment,
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof DiffLineComment>;

const FILE = parseDiff(`diff --git a/src/row.ts b/src/row.ts
index 1234567..89abcde 100644
--- a/src/row.ts
+++ b/src/row.ts
@@ -1,4 +1,5 @@
 export function row(items: Item[]) {
-  return items.map(render);
+  const visible = items.filter((i) => !i.hidden);
+  return visible.map(render);
 }
`)[0];

export const Draft: Story = {
  render: () => (
    <DiffLineComment onRemove={() => {}}>
      This re-renders on every tick; memoize the filter.
    </DiffLineComment>
  ),
};

export const Form: Story = {
  render: () => (
    <DiffLineCommentForm
      label="Line 3"
      onSubmit={() => {}}
      onCancel={() => {}}
    />
  ),
};

/** Click a line number to draft a comment under it. */
export const InADiff: Story = {
  render: function InADiff() {
    const [open, setOpen] = useState<number | null>(3);
    const [drafts, setDrafts] = useState<Record<number, string>>({
      2: "Why drop the map here?",
    });
    const key = (n?: number, o?: number) => n ?? -(o ?? 0);

    return (
      <FileDiffCard
        file={FILE}
        onLineClick={(line) => setOpen(key(line.newNum, line.oldNum))}
        renderAfterLine={(line) => {
          const k = key(line.newNum, line.oldNum);

          return (
            <>
              {drafts[k] && (
                <DiffLineComment
                  onRemove={() => setDrafts(({ [k]: _gone, ...rest }) => rest)}
                >
                  {drafts[k]}
                </DiffLineComment>
              )}
              {open === k && (
                <DiffLineCommentForm
                  label={`Line ${Math.abs(k)}`}
                  onCancel={() => setOpen(null)}
                  onSubmit={(body) => {
                    setDrafts((d) => ({ ...d, [k]: body }));
                    setOpen(null);
                  }}
                />
              )}
            </>
          );
        }}
      />
    );
  },
};
