package dev.houwert.argus.desktop.runtime.terminal

import com.jediterm.core.util.TermSize
import com.jediterm.terminal.TtyConnector
import dev.houwert.argus.core.terminals.TerminalFeed
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * JediTerm's end of a host PTY: what the store feeds in is read by JediTerm's emulator thread; keys,
 * pastes and resizes go back through [write] and [resize]. Bytes are decoded as UTF-8 across chunk
 * boundaries, as the host's PTY writes them.
 */
internal class HostTtyConnector(
  private val title: String,
  private val write: (ByteArray) -> Unit,
  private val resize: (cols: Int, rows: Int) -> Unit,
) : TtyConnector {
  private val lock = ReentrantLock()
  private val readable = lock.newCondition()
  private val pending = StringBuilder()
  private val decoder = Charsets.UTF_8.newDecoder()
    .onMalformedInput(CodingErrorAction.REPLACE)
    .onUnmappableCharacter(CodingErrorAction.REPLACE)
  /** A multi-byte character split across chunks waits here for its tail. */
  private var carry = ByteArray(0)
  @Volatile private var closed = false
  @Volatile var size: TermSize? = null
    private set

  /** The store's output for this terminal. Any thread. */
  fun accept(output: TerminalFeed.Output) {
    when (output) {
      // Reset the screen and drop its scrollback before the replay draws it again.
      TerminalFeed.Output.Reset -> append("\u001bc\u001b[3J")
      is TerminalFeed.Output.Data -> append(decode(output.bytes))
      is TerminalFeed.Output.Exit -> Unit
    }
  }

  private fun decode(bytes: ByteArray): String = lock.withLock {
    val input = ByteBuffer.wrap(carry + bytes)
    val out = CharBuffer.allocate(input.remaining() + 1)
    decoder.decode(input, out, false)
    carry = ByteArray(input.remaining()).also { input.get(it) }
    out.flip()
    out.toString()
  }

  private fun append(text: String) {
    if (text.isEmpty()) return
    lock.withLock {
      pending.append(text)
      readable.signalAll()
    }
  }

  override fun read(buffer: CharArray, offset: Int, length: Int): Int = lock.withLock {
    while (pending.isEmpty() && !closed) readable.await()
    if (pending.isEmpty()) return -1
    val count = minOf(length, pending.length)
    pending.getChars(0, count, buffer, offset)
    pending.delete(0, count)
    count
  }

  override fun write(bytes: ByteArray) = write.invoke(bytes)

  override fun write(text: String) = write.invoke(text.toByteArray(Charsets.UTF_8))

  override fun isConnected(): Boolean = !closed

  override fun resize(termSize: TermSize) {
    size = termSize
    resize.invoke(termSize.columns, termSize.rows)
  }

  override fun waitFor(): Int = lock.withLock {
    while (!closed) readable.await()
    0
  }

  override fun ready(): Boolean = lock.withLock { pending.isNotEmpty() }

  override fun getName(): String = title

  override fun close() {
    lock.withLock {
      closed = true
      readable.signalAll()
    }
  }
}
