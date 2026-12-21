package dev.houwert.argus.kit.push

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RelayKeyRingTest {
  @Test fun rotationQueuesTheOldAuthKeyAtEveryRelay() {
    val first = RelayKeys.mint()
    val ring = RelayKeyRing(first).registered("https://relay.one").registered("https://relay.two").rotated()

    assertNotEquals(first, ring.current)
    assertNotEquals(first.pushKey, ring.current.pushKey)
    assertEquals(listOf(first.authKey), ring.retired["https://relay.one"])
    assertEquals(listOf(first.authKey), ring.retired["https://relay.two"])

    val settled = ring.revoked(first.authKey, "https://relay.one")
    assertNull(settled.retired["https://relay.one"])
    assertEquals(listOf(first.authKey), settled.retired["https://relay.two"])
  }

  /** Vectors from the relay's own HMAC over its signing string. */
  @Test fun signaturesMatchTheRelay() {
    val key = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc="
    val next = "CQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQk="
    assertEquals(
      "DZntr/KF4zedRsOoSW44/MLjb46d1DNV+BAN3v55NvQ=",
      RelaySigning.signature(key, "register", "apns", "abcd", 1_800_000_000_000, next),
    )
    assertEquals(
      "hPhHNlbYqiZuidlOkigE0pqFLatOTDQ7DzbW4c7mBIc=",
      RelaySigning.signature(key, "revoke", "fcm", "abcd", 1_800_000_000_000, ""),
    )
  }
}
