package dev.houwert.argus.ui.transcript

import dev.houwert.argus.kit.protocol.generated.RemoteMessageSource

/** Where a message another agent or Argus sent came from; spec/components/agent-message.md. */
fun messageSourceBadge(source: RemoteMessageSource): String =
  when {
    source.tool == "parent_callback" -> "Argus · Child agents"
    source.parentLabel != null -> "${source.parentLabel} → ${source.tool}"
    else -> "MCP · ${source.tool}"
  }
