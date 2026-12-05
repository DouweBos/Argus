package dev.houwert.argus.kit.net

import java.io.Closeable
import java.io.EOFException
import java.io.File
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.channels.AsynchronousFileChannel
import java.nio.channels.SocketChannel
import java.nio.file.Paths
import java.nio.file.StandardOpenOption
import java.security.MessageDigest

/**
 * One open connection to the host's UI socket: a Unix domain socket on macOS and Linux,
 * a named pipe on Windows. Reads and writes may run on different threads at once.
 */
interface LocalConnection : Closeable {
  /** Up to `buffer.remaining()` bytes; throws [EOFException] once the host hung up. */
  fun read(buffer: ByteBuffer): Int
  fun write(buffer: ByteBuffer)
}

object LocalSockets {
  private const val PIPE_PREFIX = """\\.\pipe\"""
  private const val PIPE_PREFIX_RAW = """\\?\pipe\"""

  fun isPipe(path: String) = path.startsWith(PIPE_PREFIX, ignoreCase = true) || path.startsWith(PIPE_PREFIX_RAW, ignoreCase = true)

  /** The host's default UI socket for [home]; must match host-kit's `ipcPath(home, "host")`. */
  fun defaultPath(home: String, windows: Boolean = isWindows): String =
    if (windows) {
      val absolute = if (isWindows) File(home).absolutePath else home
      "${PIPE_PREFIX}argus-${homeHash(win32Resolve(absolute))}-host"
    } else {
      File(home, "host.sock").path
    }

  /** First 16 hex chars of sha256(home), so two homes never share a pipe name. */
  internal fun homeHash(home: String): String =
    MessageDigest.getInstance("SHA-256").digest(home.encodeToByteArray())
      .joinToString("") { "%02x".format(it) }.take(16)

  /**
   * Node's `path.win32.resolve` for an absolute path: backslashes, no `.`/`..` or doubled
   * separators, no trailing backslash except at a drive's root. The pipe name hashes this form.
   */
  internal fun win32Resolve(absolute: String): String {
    val unified = absolute.replace('/', '\\')
    val (root, rest) = when {
      unified.startsWith("\\\\") -> {
        val parts = unified.drop(2).split('\\').filter { it.isNotEmpty() }
        if (parts.size < 2) return unified
        "\\\\${parts[0]}\\${parts[1]}\\" to parts.drop(2)
      }
      unified.length >= 2 && unified[1] == ':' -> "${unified[0]}:\\" to unified.drop(2).split('\\')
      else -> "\\" to unified.split('\\')
    }
    val segments = ArrayList<String>()
    for (part in rest) when (part) {
      "", "." -> Unit
      ".." -> segments.removeLastOrNull()
      else -> segments += part
    }
    val joined = root + segments.joinToString("\\")
    return if (segments.isEmpty() && root.startsWith("\\\\")) joined.dropLast(1) else joined
  }

  val isWindows: Boolean get() = System.getProperty("os.name").orEmpty().startsWith("Windows")

  fun connect(path: String): LocalConnection = if (isPipe(path)) PipeConnection(path) else UnixConnection(path)
}

/**
 * Plain channel reads and writes: `Channels.newInputStream`/`newOutputStream` share the
 * channel's blocking lock, so a parked read would block every write behind it.
 */
private class UnixConnection(path: String) : LocalConnection {
  private val channel = SocketChannel.open(StandardProtocolFamily.UNIX).apply {
    connect(UnixDomainSocketAddress.of(path))
  }

  override fun read(buffer: ByteBuffer): Int {
    val n = channel.read(buffer)
    if (n < 0) throw EOFException()
    return n
  }

  override fun write(buffer: ByteBuffer) {
    while (buffer.hasRemaining()) channel.write(buffer)
  }

  override fun close() = channel.close()
}

/**
 * Overlapped I/O, unlike `RandomAccessFile`, whose synchronous handle makes a write wait
 * for the pending read. The position is ignored by pipes.
 */
private class PipeConnection(path: String) : LocalConnection {
  private val channel = AsynchronousFileChannel.open(Paths.get(path), StandardOpenOption.READ, StandardOpenOption.WRITE)

  override fun read(buffer: ByteBuffer): Int {
    val n = channel.read(buffer, 0).get()
    if (n < 0) throw EOFException()
    return n
  }

  override fun write(buffer: ByteBuffer) {
    while (buffer.hasRemaining()) channel.write(buffer, 0).get()
  }

  override fun close() = channel.close()
}
