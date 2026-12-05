package dev.houwert.argus.desktop.runtime

import dev.houwert.argus.kit.protocol.generated.DeviceAppearance
import dev.houwert.argus.kit.protocol.generated.DevicePermission
import dev.houwert.argus.kit.protocol.generated.DeviceTextSize
import dev.houwert.argus.kit.protocol.generated.DeviceToolAction
import dev.houwert.argus.kit.protocol.generated.DeviceToolState
import java.io.ByteArrayOutputStream
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts

/** Made-up content for the runtime preview. */
internal object PreviewFixtures {
  /** A three-page PDF with a heading on each page. */
  /** An emulator with TalkBack installed, layout bounds showing and Wi-Fi off. */
  fun androidDeviceTools() = DeviceToolState(
    supported = listOf(
      DeviceToolAction.appearance, DeviceToolAction.textSize, DeviceToolAction.reduceMotion, DeviceToolAction.location,
      DeviceToolAction.permission, DeviceToolAction.terminateApp, DeviceToolAction.relaunchApp, DeviceToolAction.openUrl,
      DeviceToolAction.wifi, DeviceToolAction.mobileData, DeviceToolAction.screenReader, DeviceToolAction.boldText,
      DeviceToolAction.layoutBounds,
    ),
    permissions = listOf(DevicePermission.camera, DevicePermission.microphone, DevicePermission.location, DevicePermission.notifications),
    appearance = DeviceAppearance.dark,
    textSize = DeviceTextSize.default,
    reduceMotion = false,
    foregroundApp = "com.acme.storefront.dev",
    wifi = false,
    mobileData = true,
    screenReader = true,
    boldText = false,
    layoutBounds = true,
  )

  fun pdf(): ByteArray = PDDocument().use { document ->
    val font = PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD)
    for (number in 1..3) {
      val page = PDPage()
      document.addPage(page)
      PDPageContentStream(document, page).use { content ->
        content.beginText()
        content.setFont(font, 28f)
        content.newLineAtOffset(72f, 700f)
        content.showText("Page $number of the release notes")
        content.endText()
      }
    }
    ByteArrayOutputStream().also(document::save).toByteArray()
  }
}
