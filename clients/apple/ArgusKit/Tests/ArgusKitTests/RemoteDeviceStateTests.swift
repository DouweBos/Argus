import Foundation
import Testing

@testable import ArgusKit

/// A computer that predates the DeviceHub check sends no `input_blocked`; that reads as not held.
@Suite("RemoteDeviceState DeviceHub hold")
struct RemoteDeviceStateTests {

  private func decode(_ json: String) throws -> RemoteDeviceState {
    try JSONDecoder().decode(RemoteDeviceState.self, from: Data(json.utf8))
  }

  @Test("DeviceHub's hold is read")
  func held() throws {
    let state = try decode(#"{"device_id":"A","orientation":"portrait","input_blocked":"device_hub"}"#)

    #expect(state.isHeldByDeviceHub)
  }

  @Test("an older computer's state is not held")
  func absent() throws {
    #expect(try !decode(#"{"device_id":"A","orientation":"portrait"}"#).isHeldByDeviceHub)
    #expect(try !decode(#"{"device_id":"A","orientation":"portrait","input_blocked":null}"#).isHeldByDeviceHub)
  }
}
