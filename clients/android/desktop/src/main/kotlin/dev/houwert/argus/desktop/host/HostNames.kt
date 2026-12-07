package dev.houwert.argus.desktop.host

import dev.houwert.argus.desktopkit.host.HostLockRecord

/** "Argus (Electron)", for "attached to …" and "… is running". */
val HostLockRecord.appName: String
  get() = when (owner) {
    "electron" -> "Argus (Electron)"
    "mac" -> "Argus"
    "desktop" -> "Argus"
    "mac-server" -> "Argus Server"
    else -> "argus-host"
  }
