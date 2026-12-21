import XCTest

@testable import ArgusKit

final class RelayKeyRingTests: XCTestCase {
  func testRotationQueuesTheOldAuthKeyAtEveryRelay() {
    let first = RelayKeys.mint()
    var ring = RelayKeyRing(current: first)
    ring.registered(with: "https://relay.one")
    ring.registered(with: "https://relay.two")

    ring.rotate()

    XCTAssertNotEqual(ring.current, first)
    XCTAssertNotEqual(ring.current.pushKey, first.pushKey)
    XCTAssertEqual(ring.retired["https://relay.one"], [first.authKey])
    XCTAssertEqual(ring.retired["https://relay.two"], [first.authKey])

    ring.revoked(first.authKey, at: "https://relay.one")
    XCTAssertNil(ring.retired["https://relay.one"])
    XCTAssertEqual(ring.retired["https://relay.two"], [first.authKey])
  }

  func testSignaturesMatchTheRelay() {
    let key = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc="
    let next = "CQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQk="
    XCTAssertEqual(
      RelaySigning.signature(
        authKey: key, action: "register", service: "apns", token: "abcd", timestamp: 1_800_000_000_000,
        body: next),
      "DZntr/KF4zedRsOoSW44/MLjb46d1DNV+BAN3v55NvQ=")
    XCTAssertEqual(
      RelaySigning.signature(
        authKey: key, action: "revoke", service: "fcm", token: "abcd", timestamp: 1_800_000_000_000, body: ""),
      "hPhHNlbYqiZuidlOkigE0pqFLatOTDQ7DzbW4c7mBIc=")
  }
}
