package dev.houwert.argus.ui.imageeditor

import androidx.compose.runtime.Composable
import dev.houwert.argus.core.images.ImageEdits
import dev.houwert.argus.kit.protocol.generated.RemoteImageAttachment

/**
 * Edits an attached image: full screen on a phone, a dialog with the marks in a right column on
 * the desktop. [onDone] gets the edits to keep (marks outside the crop dropped); [onCancel] leaves
 * the image as it was.
 */
@Composable
expect fun ImageEditor(attachment: RemoteImageAttachment, edits: ImageEdits, onDone: (ImageEdits) -> Unit, onCancel: () -> Unit)

/** Done and Cancel, reported the same way on every platform. */
internal fun ImageEditorState.finish(done: Boolean, onDone: (ImageEdits) -> Unit, onCancel: () -> Unit) {
  val result = result()
  ImageEditorEvents.report(ImageEditorOutcome.of(if (done) result else edits, done))
  if (done) onDone(result) else onCancel()
}
