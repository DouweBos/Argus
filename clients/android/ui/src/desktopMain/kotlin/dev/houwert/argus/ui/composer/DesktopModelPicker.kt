package dev.houwert.argus.ui.composer

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import dev.houwert.argus.ui.components.floatingSurface

/** The pill with its panel floating above it; Effort's levels drop beside the panel. */
@Composable
internal fun DesktopModelPill(composer: ComposerModel, open: Boolean, onOpenChange: (Boolean) -> Unit) {
  Box {
    ComposerModelPill(composer, open = open) { onOpenChange(true) }
    if (open) {
      Popup(
        popupPositionProvider = AbovePill,
        onDismissRequest = { onOpenChange(false) },
        properties = PopupProperties(focusable = true),
      ) {
        ModelPickerPanel(
          composer, { onOpenChange(false) }, Modifier.width(ModelPickerPanelWidth).floatingSurface(), focusSearch = true,
          effortMenu = { effortOpen, close ->
            if (effortOpen) {
              Popup(popupPositionProvider = BesideRow, onDismissRequest = close, properties = PopupProperties(focusable = true)) {
                EffortLevelList(composer, { close(); onOpenChange(false) }, Modifier.width(180.dp).floatingSurface())
              }
            }
          },
        )
      }
    }
  }
}

/** Above the anchor, start-aligned, kept inside the window. */
private object AbovePill : PopupPositionProvider {
  private const val GAP = 6

  override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize): IntOffset {
    val x = anchorBounds.left.coerceIn(0, (windowSize.width - popupContentSize.width).coerceAtLeast(0))
    val above = anchorBounds.top - GAP - popupContentSize.height
    val y = if (above >= 0) above else (anchorBounds.bottom + GAP).coerceAtMost((windowSize.height - popupContentSize.height).coerceAtLeast(0))
    return IntOffset(x, y)
  }
}

/** To the right of the anchor, its bottom on the anchor's bottom; flips left when there's no room. */
private object BesideRow : PopupPositionProvider {
  override fun calculatePosition(anchorBounds: IntRect, windowSize: IntSize, layoutDirection: LayoutDirection, popupContentSize: IntSize): IntOffset {
    val right = anchorBounds.right + 8
    val x = if (right + popupContentSize.width <= windowSize.width) right else (anchorBounds.left - 8 - popupContentSize.width).coerceAtLeast(0)
    val y = (anchorBounds.bottom - popupContentSize.height).coerceIn(0, (windowSize.height - popupContentSize.height).coerceAtLeast(0))
    return IntOffset(x, y)
  }
}
