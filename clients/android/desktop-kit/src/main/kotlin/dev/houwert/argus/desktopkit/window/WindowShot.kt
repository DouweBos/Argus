package dev.houwert.argus.desktopkit.window

import com.sun.jna.Library
import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.ptr.IntByReference
import java.awt.Rectangle
import java.awt.Robot
import java.awt.Window
import java.io.File
import javax.imageio.ImageIO

/**
 * This app's own window as a PNG, for the runtime preview. On macOS `screencapture -l` takes only
 * our window by its id, whatever overlaps it; elsewhere the window is raised and its bounds read.
 */
object WindowShot {
  fun save(window: Window, file: File) {
    file.parentFile?.mkdirs()
    val id = if (System.getProperty("os.name").startsWith("Mac")) MacWindows.idOf(ProcessHandle.current().pid(), (window as? java.awt.Frame)?.title) else null
    if (id != null) {
      ProcessBuilder("screencapture", "-x", "-o", "-l", id.toString(), file.path).inheritIO().start().waitFor()
    } else {
      window.isAlwaysOnTop = true
      window.toFront()
      Thread.sleep(300)
      ImageIO.write(Robot().createScreenCapture(Rectangle(window.locationOnScreen, window.size)), "png", file)
      window.isAlwaysOnTop = false
    }
    println("[runtime-preview] saved ${file.path}")
  }
}

/** The CoreGraphics window number of one of our own windows, by title. */
private object MacWindows {
  @Suppress("FunctionName")
  private interface CoreGraphics : Library {
    fun CGWindowListCopyWindowInfo(option: Int, relativeToWindow: Int): Pointer?
  }

  @Suppress("FunctionName")
  private interface CoreFoundation : Library {
    fun CFArrayGetCount(array: Pointer): Long
    fun CFArrayGetValueAtIndex(array: Pointer, index: Long): Pointer
    fun CFDictionaryGetValue(dictionary: Pointer, key: Pointer): Pointer?
    fun CFNumberGetValue(number: Pointer, type: Int, value: IntByReference): Boolean
    fun CFStringCreateWithCString(allocator: Pointer?, text: String, encoding: Int): Pointer
    fun CFStringGetCString(string: Pointer, buffer: ByteArray, size: Long, encoding: Int): Boolean
    fun CFRelease(value: Pointer)
  }

  private const val UTF8 = 0x08000100
  private const val INT = 9

  fun idOf(pid: Long, title: String?): Int? = runCatching {
    val cg = Native.load("CoreGraphics", CoreGraphics::class.java)
    val cf = Native.load("CoreFoundation", CoreFoundation::class.java)
    val key = { name: String -> cf.CFStringCreateWithCString(null, name, UTF8) }
    val ownerKey = key("kCGWindowOwnerPID")
    val numberKey = key("kCGWindowNumber")
    val nameKey = key("kCGWindowName")
    val list = cg.CGWindowListCopyWindowInfo(0, 0) ?: return null
    try {
      (0 until cf.CFArrayGetCount(list)).firstNotNullOfOrNull { index ->
        val info = cf.CFArrayGetValueAtIndex(list, index)
        val owner = cf.CFDictionaryGetValue(info, ownerKey)?.let { number -> IntByReference().also { cf.CFNumberGetValue(number, INT, it) }.value }
        val name = cf.CFDictionaryGetValue(info, nameKey)?.let { text -> ByteArray(512).also { cf.CFStringGetCString(text, it, 512, UTF8) }.decodeToString().trimEnd('\u0000') }
        if (owner?.toLong() != pid || (title != null && name != title)) return@firstNotNullOfOrNull null
        cf.CFDictionaryGetValue(info, numberKey)?.let { number -> IntByReference().also { cf.CFNumberGetValue(number, INT, it) }.value }
      }
    } finally {
      cf.CFRelease(list)
      listOf(ownerKey, numberKey, nameKey).forEach(cf::CFRelease)
    }
  }.getOrNull()
}
