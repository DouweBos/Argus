package dev.houwert.argus.core.settings

import dev.houwert.argus.kit.protocol.generated.DiskCategory
import dev.houwert.argus.kit.protocol.generated.DiskCategoryUsage
import dev.houwert.argus.kit.protocol.generated.DiskReclaimTrigger
import dev.houwert.argus.kit.protocol.generated.DiskUsage

/** The words around Argus's disk use: what each category is, how much it takes, the last reclaim. */
object DiskUsageFormat {
  fun label(category: DiskCategory): String = when (category) {
    DiskCategory.freeSlots -> "Released worktree folders"
    DiskCategory.derivedData -> "Xcode build data"
    DiskCategory.simulators -> "Simulators"
    DiskCategory.leftovers -> "Leftovers"
    DiskCategory.disposable -> "Disposable build output"
    else -> category.rawValue
  }

  fun description(category: DiskCategory): String = when (category) {
    DiskCategory.freeSlots -> "Reset folders kept so new sessions start with warm build caches. Only reclaimed when you ask."
    DiskCategory.derivedData -> "Build data of worktrees that no longer exist."
    DiskCategory.simulators -> "Simulators Argus created for projects you removed."
    DiskCategory.leftovers -> "Half-removed folders and agent temp files."
    DiskCategory.disposable -> "Build output a project declared disposable."
    else -> ""
  }

  /** "3 items, 4.2 GB" */
  fun detail(usage: DiskCategoryUsage): String {
    val n = usage.count.toInt()
    return "$n ${noun(usage.category, n)}, ${WorktreeCleanupFormat.bytes(usage.bytes)}"
  }

  fun total(usage: DiskUsage?): String {
    val bytes = usage?.reclaimableBytes ?: 0.0
    return if (bytes <= 0) "Nothing to reclaim" else "${WorktreeCleanupFormat.bytes(bytes)} reclaimable"
  }

  fun lastReclaimLine(usage: DiskUsage?, now: Long = System.currentTimeMillis()): String? {
    val last = usage?.lastReclaim ?: return null
    val kind = if (last.trigger == DiskReclaimTrigger.scheduled) "Last automatic reclaim" else "Last reclaim"
    val n = last.removed.toInt()
    val what = if (n == 0) "removed nothing" else "freed ${WorktreeCleanupFormat.bytes(last.freedBytes)} from $n item${plural(n)}"
    val failed = if (last.failed > 0) ", ${last.failed} couldn't be removed" else ""
    return "$kind ${WorktreeCleanupFormat.relative(last.at, now)} $what$failed."
  }

  fun foldersKept(n: Long): String = if (n == 0L) "Off" else "$n per project"

  fun unusedAfter(days: Long): String = when (days) {
    0L -> "Never"
    1L -> "After 1 day"
    else -> "After $days days"
  }

  private fun noun(category: DiskCategory, n: Int): String = when (category) {
    DiskCategory.freeSlots -> "folder${plural(n)}"
    DiskCategory.simulators -> "simulator${plural(n)}"
    else -> "item${plural(n)}"
  }

  private fun plural(n: Int) = if (n == 1) "" else "s"
}
