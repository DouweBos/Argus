import Testing

@testable import ArgusKit

@Suite("Account vault item")
struct AccountVaultItemTests {
  @Test func argusKeepsItsItemAndEmbeddersGetTheirOwn() {
    #expect(KeychainAccountVault.item(for: .argus) == "argus.account")
    #expect(KeychainAccountVault.item(for: .init(id: "proteus")) == "proteus.account")
  }
}
