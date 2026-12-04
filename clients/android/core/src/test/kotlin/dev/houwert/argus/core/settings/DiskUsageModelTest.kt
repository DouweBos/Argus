package dev.houwert.argus.core.settings

import dev.houwert.argus.core.support.FakeBackend
import dev.houwert.argus.kit.protocol.generated.DiskCategory
import dev.houwert.argus.kit.protocol.generated.DiskCategoryUsage
import dev.houwert.argus.kit.protocol.generated.DiskCleanupPolicy
import dev.houwert.argus.kit.protocol.generated.DiskItem
import dev.houwert.argus.kit.protocol.generated.DiskReclaim
import dev.houwert.argus.kit.protocol.generated.DiskReclaimTrigger
import dev.houwert.argus.kit.protocol.generated.DiskUsage
import dev.houwert.argus.kit.protocol.generated.Methods
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Test

class DiskUsageModelTest {
  private val now = 1_700_000_000_000L

  private fun usage(enabled: Boolean = true, maxFree: Int = 4) =
    """{"scanned_at":1,"reclaimable_bytes":3000000000,""" +
      """"policy":{"enabled":$enabled,"pool_max_free":$maxFree,"pool_idle_days":14},"categories":[""" +
      """{"category":"leftovers","count":1,"bytes":1000000000,"items":[{"category":"leftovers","name":"tmp","path":"/t","bytes":1000000000}]},""" +
      """{"category":"free_slots","count":2,"bytes":2000000000,"items":[""" +
      """{"category":"free_slots","name":"a","project_name":"Argus","path":"/a","bytes":500000000},""" +
      """{"category":"free_slots","name":"b","project_name":"Argus","path":"/b","bytes":1500000000}]},""" +
      """{"category":"simulators","count":0,"bytes":0,"items":[]}]}"""

  @Test fun loadsAndOrdersTheCategoriesWithSomethingInThem() = runTest {
    val backend = FakeBackend()
    backend.reply(Methods.DiskUsage, usage())
    val model = DiskUsageModel { backend }
    model.load()
    val categories = DiskUsageModel.nonEmpty(model.usage.value)
    assertEquals(listOf(DiskCategory.freeSlots, DiskCategory.leftovers), categories.map { it.category })
    assertEquals(listOf("b", "a"), DiskUsageModel.largest(categories.first()).map { it.name })
    assertNull(model.error.value)
  }

  @Test fun aRefusedPolicyRollsBack() = runTest {
    val backend = FakeBackend()
    backend.reply(Methods.DiskUsage, usage())
    val model = DiskUsageModel { backend }
    model.load()
    val before = assertNotNull(model.usage.value?.policy)
    backend.fail(Methods.DiskSetPolicy)
    assertFalse(model.setPolicy(before.copy(enabled = false)))
    assertEquals(before, model.usage.value?.policy)
    assertNotNull(model.error.value)
  }

  @Test fun aSavedPolicyKeepsWhatTheComputerStored() = runTest {
    val backend = FakeBackend()
    backend.reply(Methods.DiskUsage, usage())
    backend.reply(Methods.DiskSetPolicy, """{"enabled":true,"pool_max_free":0,"pool_idle_days":14}""")
    val model = DiskUsageModel { backend }
    model.load()
    assertTrue(model.setPolicy(model.usage.value!!.policy.copy(poolMaxFree = 0)))
    assertEquals(0L, model.usage.value?.policy?.poolMaxFree)
    assertEquals(JsonPrimitive(0), backend.params(Methods.DiskSetPolicy)?.get("pool_max_free"))
  }

  @Test fun reclaimingSendsTheCategoriesAndReloads() = runTest {
    val backend = FakeBackend()
    backend.reply(Methods.DiskUsage, usage())
    backend.reply(Methods.DiskReclaim, """{"at":1,"trigger":"manual","freed_bytes":1000000000,"removed":1,"failed":0}""")
    val model = DiskUsageModel { backend }

    val result = model.reclaim(listOf(DiskCategory.leftovers))

    assertEquals(1L, result?.removed)
    assertEquals(JsonArray(listOf(JsonPrimitive("leftovers"))), backend.params(Methods.DiskReclaim)?.get("categories"))
    assertFalse(model.reclaiming.value)
    assertEquals(1, backend.count(Methods.DiskUsage))

    model.reclaim()
    val all = backend.params(Methods.DiskReclaim)?.get("categories")
    assertTrue(all == null || all == JsonNull)
  }

  @Test fun aFailedReclaimReportsTheError() = runTest {
    val backend = FakeBackend()
    backend.fail(Methods.DiskReclaim)
    val model = DiskUsageModel { backend }
    assertNull(model.reclaim())
    assertNotNull(model.error.value)
    assertFalse(model.reclaiming.value)
  }

  @Test fun describesTheLastReclaim() {
    val day = 86_400_000.0
    val policy = DiskCleanupPolicy(true, 4, 14)
    fun with(reclaim: DiskReclaim) = DiskUsage(1.0, emptyList(), 0.0, policy, reclaim)
    assertEquals(
      "Last automatic reclaim 2 days ago freed 4.2 GB from 3 items.",
      DiskUsageFormat.lastReclaimLine(with(DiskReclaim(now - 2 * day, DiskReclaimTrigger.scheduled, 4.2e9, 3, 0)), now),
    )
    assertEquals(
      "Last reclaim 2 days ago removed nothing, 1 couldn't be removed.",
      DiskUsageFormat.lastReclaimLine(with(DiskReclaim(now - 2 * day, DiskReclaimTrigger.manual, 0.0, 0, 1)), now),
    )
    assertEquals("Nothing to reclaim", DiskUsageFormat.total(with(DiskReclaim(0.0, DiskReclaimTrigger.manual, 0.0, 0, 0))))
  }

  @Test fun countsEachCategoryInItsOwnNoun() {
    val item = DiskItem(DiskCategory.freeSlots, "a", null, "/a", 1e9)
    assertEquals("2 folders, 2.5 GB", DiskUsageFormat.detail(DiskCategoryUsage(DiskCategory.freeSlots, 2, 2.5e9, listOf(item))))
    assertEquals("1 simulator, 900 MB", DiskUsageFormat.detail(DiskCategoryUsage(DiskCategory.simulators, 1, 9e8, emptyList())))
  }
}
