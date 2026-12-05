package dev.houwert.argus.desktop.platform

import com.sun.jna.Library
import com.sun.jna.Native
import com.sun.jna.ptr.IntByReference
import java.util.concurrent.LinkedBlockingQueue
import kotlin.concurrent.thread

/** The few Win32 calls the app needs, through JNA; only ever loaded on Windows. */
private interface Kernel32 : Library {
  fun SetThreadExecutionState(flags: Int): Int
  fun GetCurrentPackageFullName(length: IntByReference, name: CharArray?): Int
}

object WindowsApi {
  private const val ES_CONTINUOUS = 0x80000000.toInt()
  private const val ES_SYSTEM_REQUIRED = 0x00000001
  private const val APPMODEL_ERROR_NO_PACKAGE = 15700

  private val kernel32: Kernel32? by lazy {
    if (!DesktopShell.isWindows) null else runCatching { Native.load("kernel32", Kernel32::class.java) }.getOrNull()
  }

  /** Installed from the Microsoft Store (an MSIX package identity), which updates the app itself. */
  val hasPackageIdentity: Boolean by lazy {
    val api = kernel32 ?: return@lazy false
    runCatching { api.GetCurrentPackageFullName(IntByReference(0), null) != APPMODEL_ERROR_NO_PACKAGE }.getOrDefault(false)
  }

  /**
   * Keeps Windows from sleeping while held, as the Mac host's `caffeinate` does. The state is
   * per thread, so one thread of our own sets and clears it.
   */
  object KeepAwake {
    private val requests = LinkedBlockingQueue<Boolean>()
    private val worker by lazy {
      thread(name = "argus-keep-awake", isDaemon = true) {
        while (true) {
          val hold = requests.take()
          kernel32?.SetThreadExecutionState(if (hold) ES_CONTINUOUS or ES_SYSTEM_REQUIRED else ES_CONTINUOUS)
        }
      }
    }

    fun set(hold: Boolean) {
      if (kernel32 == null) return
      worker
      requests.put(hold)
    }
  }
}
