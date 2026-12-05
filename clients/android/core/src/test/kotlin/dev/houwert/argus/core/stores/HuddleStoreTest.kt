package dev.houwert.argus.core.stores

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlinx.serialization.json.Json

class HuddleStoreTest {
  @Test
  fun readsTheRoomsOfAChange() {
    val arg = Json.parseToJsonElement(
      """{"rooms":[{"id":"r1","token":"t","agent_id":"a1","device_key":"","created_at":1,"expires_at":2,
        "guests":[{"member_id":"m","dev_static_pub":"k","label":"Ada","state":"pending","joined_at":1,"connected":true,"typing":false}],
        "host_typing":false,"host_label":"Me","chat":[]}]}""",
    )
    val rooms = HuddleStore.rooms(arg)!!
    assertEquals("a1", rooms.single().agentId)
    assertEquals("Ada", rooms.single().guests.single().label)
    assertNull(HuddleStore.rooms(Json.parseToJsonElement("""{"nope":1}""")))
  }
}
