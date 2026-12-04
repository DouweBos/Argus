import ArgusKit
import Testing

@testable import ArgusCore

@Suite("Android wireless pairing")
@MainActor
struct AndroidPairingModelTests {
  @Test("groups a phone's pairing and connect services into one row")
  func groups() {
    let phones = AndroidPairingModel.group([
      .init(name: "adb-R58M12345AB-AbCdEf", kind: .connect, address: "192.168.1.23:41235"),
      .init(name: "adb-OTHER-QwErTy", kind: .connect, address: "192.168.1.31:43817"),
      .init(name: "adb-R58M12345AB-AbCdEf", kind: .pairing, address: "192.168.1.23:37099"),
    ])
    #expect(phones.map(\.id) == ["adb-R58M12345AB-AbCdEf", "adb-OTHER-QwErTy"])
    #expect(phones[0].pairingAddress == "192.168.1.23:37099")
    #expect(phones[0].connectAddress == "192.168.1.23:41235")
    #expect(phones[0].label == "R58M12345AB")
    #expect(phones[1].pairingAddress == nil)
  }

  @Test("choosing a phone fills pairing first, else goes to connect")
  func choose() {
    let model = AndroidPairingModel(step: .pair, phones: [], discoveryAvailable: true)
    model.choose(.init(id: "a", pairingAddress: "10.0.0.2:37099", connectAddress: "10.0.0.2:5555"))
    #expect(model.step == .pair)
    #expect(model.pairingAddress == "10.0.0.2:37099")
    model.choose(.init(id: "b", connectAddress: "10.0.0.3:5555"))
    #expect(model.step == .connect)
    #expect(model.connectAddress == "10.0.0.3:5555")
  }

  @Test("pairing needs an address and six digits")
  func canPair() {
    let model = AndroidPairingModel(
      step: .pair, phones: [], discoveryAvailable: false, pairingAddress: "10.0.0.2:37099", pairingCode: "123 45")
    #expect(!model.canPair)
    model.pairingCode = "123 456"
    #expect(model.canPair)
    #expect(AndroidPairingModel.host(of: "10.0.0.2:37099") == "10.0.0.2")
  }
}
