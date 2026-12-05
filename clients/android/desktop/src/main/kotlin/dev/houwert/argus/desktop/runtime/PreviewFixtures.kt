package dev.houwert.argus.desktop.runtime

import java.io.ByteArrayOutputStream
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts

/** Made-up content for the runtime preview. */
internal object PreviewFixtures {
  /** A three-page PDF with a heading on each page. */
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
