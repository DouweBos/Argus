import ArgusCore
import ArgusKit
import Foundation
import Testing

@MainActor
@Suite("Host features")
struct HostFeaturesTests {
  @Test("reads a Windows host's features with its grants")
  func readsFeatures() async {
    let store = HostStore()
    let backend = FakeBackend()
    backend.reply(
      .deviceCapabilities,
      #"{"capabilities":["monitor"],"host":{"platform":"win32","ios_simulators":false,"xcode":false,"keep_awake":false,"mac_app_mirroring":false,"handoff":false,"mac_preferences":false}}"#
    )
    await store.attach(backend)

    #expect(await store.refreshGrants() == ["monitor"])
    #expect(store.hostFeatures.platform == "win32")
    #expect(!store.hostFeatures.iosSimulators)
    #expect(!store.hostFeatures.handoff)
  }

  @Test("a host from before the flags is a Mac")
  func olderHostIsMac() async {
    let store = HostStore()
    let backend = FakeBackend()
    backend.reply(.deviceCapabilities, #"{"capabilities":["monitor","control"]}"#)
    await store.attach(backend)

    await store.refreshGrants()
    #expect(store.hasControl)
    #expect(store.hostFeatures.iosSimulators)
    #expect(store.hostFeatures.platform == "darwin")
  }
}
