/**
 * Edits an image attached to the composer before it goes to the agent:
 * rotate, crop, redact, and numbered pins, boxes and arrows with notes, plus
 * freehand strokes. See spec/components/image-editor.md.
 */

import {
  CROP_ASPECTS,
  type CropAspect,
  finishImageEdits,
  hasImageEdits,
  type ImageEdits,
  marksOutsideCrop,
} from "@argus/client-core";
import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  type ImageEditorTool,
  ImageEditorCanvas,
  Icons,
  SegmentedControl,
  Select,
} from "@argus/peacock";
import { useId, useState } from "react";
import { useEditorShortcuts } from "./useEditorShortcuts";
import { useCanvasGestures } from "./useCanvasGestures";
import { useImageEditor } from "./useImageEditor";
import { MarkList } from "./MarkList";
import styles from "./ImageEditorDialog.module.css";

const TOOLS: { value: ImageEditorTool; label: string }[] = [
  { value: "crop", label: "Crop" },
  { value: "pin", label: "Pin" },
  { value: "box", label: "Box" },
  { value: "arrow", label: "Arrow" },
  { value: "draw", label: "Draw" },
  { value: "redact", label: "Redact" },
];

const HINTS: Record<ImageEditorTool, string> = {
  crop: "Drag a corner or edge of the frame, or drag inside it to move it",
  pin: "Click the image to drop a pin",
  box: "Drag across the image to draw a box",
  arrow: "Drag from where the arrow starts to where it points",
  draw: "Drag to draw freehand",
  redact: "Drag across what the agent shouldn't see to black it out",
};

export function ImageEditorDialog({
  url,
  edits: initial,
  onDone,
  onCancel,
}: {
  /** The original image, never an edited rendering of it. */
  url: string;
  edits: ImageEdits | undefined;
  /** Bakes the edits in; the dialog waits for it, so nothing is sent unedited meanwhile. */
  onDone: (edits: ImageEdits) => Promise<void>;
  onCancel: () => void;
}) {
  const titleId = useId();
  const editor = useImageEditor(url, initial);
  const { edits, tool } = editor;
  const gestures = useCanvasGestures({
    tool,
    edits,
    aspect: editor.aspect,
    image: editor.size,
    preview: editor.preview,
    commit: editor.commit,
    addMark: editor.addMark,
  });
  const [saving, setSaving] = useState(false);
  const done = () => {
    if (saving) {
      return;
    }
    setSaving(true);
    onDone(finishImageEdits(edits)).catch(() => setSaving(false));
  };
  useEditorShortcuts({
    tool,
    setTool: editor.setTool,
    undo: editor.undo,
    redo: editor.redo,
    done,
  });
  const outside = marksOutsideCrop(edits);
  const hint =
    outside > 0
      ? `${outside} ${outside === 1 ? "mark is" : "marks are"} outside the crop`
      : HINTS[tool];

  return (
    <Dialog size="full" title="Edit Image" titleId={titleId} onClose={onCancel}>
      <DialogBody flush className={styles.body}>
        <div className={styles.toolbar}>
          <SegmentedControl
            aria-label="Tool"
            options={TOOLS.map((t) => ({ value: t.value, label: t.label }))}
            size="md"
            value={tool}
            onChange={editor.setTool}
          />
          <Button
            leading={<Icons.RotateLeftIcon size={13} />}
            size="sm"
            title="Rotate Left"
            variant="ghost"
            onClick={editor.rotate}
          >
            Rotate Left
          </Button>
          {tool === "crop" && (
            <>
              <span className={styles.spacer} />
              <div className={styles.aspect}>
              <Select
                aria-label="Aspect"
                value={editor.aspect}
                onChange={(e) => editor.setAspect(e.target.value as CropAspect)}
              >
                {CROP_ASPECTS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </Select>
              </div>
              <Button size="sm" variant="secondary" onClick={editor.resetCrop}>
                Reset
              </Button>
            </>
          )}
        </div>
        <div className={styles.content}>
          <div className={styles.canvas} aria-label="Image to edit" role="img">
            {editor.image && (
              <ImageEditorCanvas
                draft={gestures.draft}
                edits={edits}
                focusedMarkId={editor.focused}
                imageHeight={editor.image.size.height}
                imageWidth={editor.image.size.width}
                src={editor.image.src}
                tool={tool}
                onPointerDown={gestures.onPointerDown}
                onPointerMove={gestures.onPointerMove}
                onPointerUp={gestures.onPointerUp}
              />
            )}
          </div>
          <MarkList
            focused={editor.focused}
            marks={edits.marks}
            onFocus={editor.setFocused}
            onNote={editor.setNote}
            onRemove={editor.removeMark}
          />
        </div>
      </DialogBody>
      <DialogFooter
        leading={
          <span className={outside > 0 ? styles.warning : styles.hint}>{hint}</span>
        }
      >
        <Button
          disabled={!editor.canUndo}
          size="sm"
          title="Undo"
          variant="ghost"
          onClick={editor.undo}
        >
          <Icons.UndoIcon size={13} />
        </Button>
        <Button
          disabled={!editor.canRedo}
          size="sm"
          title="Redo"
          variant="ghost"
          onClick={editor.redo}
        >
          <Icons.RedoIcon size={13} />
        </Button>
        <Button disabled={!hasImageEdits(edits)} size="sm" variant="secondary" onClick={editor.clearAll}>
          Clear All
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={saving}
          size="sm"
          title="Done (⌘Return)"
          variant="primary"
          onClick={done}
        >
          Done
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
