package dev.houwert.argus.desktop.code

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.DisposableEffect
import dev.houwert.argus.core.code.CodeLanguage
import dev.houwert.argus.core.code.CodeWorkspace
import dev.houwert.argus.core.stores.observeIpc
import dev.houwert.argus.kit.net.Transport
import dev.houwert.argus.core.stores.HostStore
import java.util.WeakHashMap

/**
 * Each session's [CodeWorkspace], kept while the host store lives, so its open tabs survive a trip to
 * another screen and the files tab and the editor share one.
 */
internal object CodeWorkspaces {
  private val byHost = WeakHashMap<HostStore, MutableMap<String, CodeWorkspace>>()

  /** Where the next file opened in a session's code panel came from, for telemetry; a route from elsewhere is a `link`. */
  val openSources = HashMap<String, String>()

  private val languages = WeakHashMap<HostStore, MutableMap<String, CodeLanguage>>()

  fun of(host: HostStore, sessionId: String): CodeWorkspace =
    byHost.getOrPut(host) { HashMap() }.getOrPut(sessionId) { CodeWorkspace(sessionId) { host.backend } }

  fun language(host: HostStore, sessionId: String): CodeLanguage =
    languages.getOrPut(host) { HashMap() }.getOrPut(sessionId) { CodeLanguage(sessionId) { host.backend } }
}

/**
 * The session's language servers, subscribed to its diagnostics while the editor shows; documents
 * are opened again after a reconnect, since the host forgot them.
 */
@Composable
internal fun rememberCodeLanguage(host: HostStore, sessionId: String): CodeLanguage {
  val language = remember(host, sessionId) { CodeWorkspaces.language(host, sessionId) }
  val connection by host.connection.collectAsState()
  LaunchedEffect(language, connection) {
    if (connection != Transport.State.Ready) return@LaunchedEffect
    language.forgetOpened()
    language.subscribe(true)
  }
  DisposableEffect(language) {
    val stop = host.observeIpc { channel, args, _ -> language.receive(channel, args) }
    onDispose { stop() }
  }
  return language
}

/** The session's code workspace with its file list loaded on every (re)connect. */
@Composable
internal fun rememberCodeWorkspace(host: HostStore, sessionId: String): CodeWorkspace {
  val workspace = remember(host, sessionId) { CodeWorkspaces.of(host, sessionId) }
  val connection by host.connection.collectAsState()
  LaunchedEffect(workspace, connection) { workspace.loadFiles() }
  return workspace
}
