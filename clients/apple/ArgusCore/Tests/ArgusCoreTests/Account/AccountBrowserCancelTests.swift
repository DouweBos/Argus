@testable import ArgusCore
import Foundation
import Testing

@MainActor
@Suite("Account browser sign-in cancel")
struct AccountBrowserCancelTests {
  @Test("cancelling a sign-in stuck in the browser signs out quietly")
  func cancel() async throws {
    let service = FakeAccountService()
    let auth = FakeAccountAuth()
    auth.browserNeverReturns = true
    let store = AccountStore(
      auth: auth, vault: MemoryAccountVault(.empty), deviceKind: "mac", deviceName: { "Mac" },
      baseURL: URL(string: "https://example.test/argus/account/v1")!, http: service.http)
    await store.start()
    let running = Task { await store.signIn(with: .github) }
    while !store.isWaitingOnBrowser { await Task.yield() }
    #expect(store.signingInWith == .github)

    store.cancelBrowserSignIn()
    await running.value
    #expect(store.phase == .signedOut)
    #expect(store.error == nil)
    #expect(!store.isWaitingOnBrowser)
    #expect(store.signingInWith == nil)
  }
}
