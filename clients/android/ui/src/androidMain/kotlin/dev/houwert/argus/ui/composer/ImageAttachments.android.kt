package dev.houwert.argus.ui.composer

import android.graphics.Bitmap
import dev.houwert.argus.ui.platform.compress

/** A camera frame has no source bytes; JPEG keeps it under the gateway's frame limit. */
fun ImageAttachments.pending(photo: Bitmap): PendingImage? =
  compress(photo, Bitmap.CompressFormat.JPEG, 80)?.let { PendingImage(attachment(it, "image/jpeg")) }

/** A pasted image with no source bytes, as lossless PNG. */
fun ImageAttachments.pendingPasted(image: Bitmap): PendingImage? =
  compress(image, Bitmap.CompressFormat.PNG, 100)?.let { PendingImage(attachment(it, "image/png")) }
