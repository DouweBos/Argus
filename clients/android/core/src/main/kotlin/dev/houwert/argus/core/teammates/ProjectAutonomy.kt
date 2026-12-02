package dev.houwert.argus.core.teammates

import dev.houwert.argus.core.automations.Autonomy
import dev.houwert.argus.kit.protocol.generated.AutonomyLevel
import dev.houwert.argus.kit.protocol.generated.Teammate
import dev.houwert.argus.kit.protocol.generated.TeammateProjectAutonomy

/** A teammate's per-project autonomy: in a listed project it replaces the teammate's own level. */
object ProjectAutonomy {
  fun of(teammate: Teammate): Map<String, Autonomy> =
    teammate.projectAutonomy.orEmpty().mapNotNull { e -> Autonomy.fromRaw(e.autonomy.rawValue)?.let { e.repoRoot to it } }.toMap()

  /** The overrides worth sending: only projects in scope, in scope order. */
  fun wire(overrides: Map<String, Autonomy>, repoRoots: List<String>): List<TeammateProjectAutonomy> =
    repoRoots.mapNotNull { root -> overrides[root]?.let { TeammateProjectAutonomy(root, AutonomyLevel(it.rawValue)) } }

  /** The full list to send, or null when the scoped overrides didn't change. */
  fun patch(
    saved: Map<String, Autonomy>?,
    savedRoots: List<String>?,
    draft: Map<String, Autonomy>,
    draftRoots: List<String>,
  ): List<TeammateProjectAutonomy>? {
    val next = wire(draft, draftRoots)
    val before = if (saved == null || savedRoots == null) null else wire(saved, savedRoots)
    return next.takeIf { it != before }
  }

  fun defaultLabel(teammateAutonomy: Autonomy?): String = "Default (${teammateAutonomy?.label ?: "Inherit"})"

  const val SCOPE_CAPTION =
    "The repos it may read and work in. A project's autonomy replaces this teammate's own there, higher or lower; " +
      "the project's own ceiling still applies."
}
