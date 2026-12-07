package dev.houwert.argus.desktop.storage

import dev.houwert.argus.app.stores.AppStore
import dev.houwert.argus.desktopkit.storage.FileKeyValueStore
import dev.houwert.argus.kit.account.AccountAuthenticating
import dev.houwert.argus.kit.account.AccountServiceConfig
import dev.houwert.argus.kit.net.NetworkPathWatcher
import dev.houwert.argus.kit.storage.InMemorySealedFiles
import dev.houwert.argus.kit.storage.InMemorySecretStore
import dev.houwert.argus.kit.storage.Keystore
import dev.houwert.argus.kit.storage.Preferences
import java.io.File
import java.net.InetAddress
import kotlinx.coroutines.CoroutineScope

/**
 * The shared screens' [AppStore], around the one host this app supervises. Nothing is paired:
 * the host is local, so pairings, sealed answers and network routes stay empty.
 */
object DesktopAppStore {
  fun create(scope: CoroutineScope, dataDir: File): AppStore = AppStore(
    scope = scope,
    keystore = Keystore(InMemorySecretStore()),
    preferences = Preferences(FileKeyValueStore(File(dataDir, "preferences.json"))),
    sealedFiles = InMemorySealedFiles(),
    networkPaths = NoNetworkPaths,
    defaultDeviceName = runCatching { InetAddress.getLocalHost().hostName }.getOrDefault("Desktop"),
    accountAuth = NoAccountSignIn,
  )

  /** The local host never moves. */
  private object NoNetworkPaths : NetworkPathWatcher {
    override fun start(onChange: () -> Unit) = Unit
    override fun stop() = Unit
  }

  /** Signing in to an Argus account happens on the Mac or the phone for now. */
  private object NoAccountSignIn : AccountAuthenticating {
    override suspend fun configure(config: AccountServiceConfig) = Unit
    override val isSignedIn: Boolean get() = false
    override suspend fun signInWithApple(idToken: String?) = unsupported()
    override suspend fun signInWithGitHub() = unsupported()
    override suspend fun sendEmailCode(email: String) = unsupported()
    override suspend fun verifyEmailCode(code: String) = unsupported()
    override suspend fun token(): String? = null
    override suspend fun signOut() = Unit

    private fun unsupported(): Nothing = throw UnsupportedOperationException("Sign in from Argus on your phone or Mac")
  }
}
