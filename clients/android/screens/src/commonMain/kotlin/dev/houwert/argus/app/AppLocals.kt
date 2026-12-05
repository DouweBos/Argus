package dev.houwert.argus.app

import androidx.compose.runtime.staticCompositionLocalOf
import dev.houwert.argus.app.navigation.Router
import dev.houwert.argus.app.stores.AppStore

val LocalAppStore = staticCompositionLocalOf<AppStore> { error("No AppStore") }
val LocalRouter = staticCompositionLocalOf<Router> { error("No Router") }
