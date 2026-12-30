import Foundation
import Testing

@testable import ArgusKit

struct ImageRefTests {
  @Test("every connection declares image_refs first")
  func declaresImageRefs() throws {
    let data = try #require(ClientFeatures.request(seq: 0))
    let json = try ProtocolCodec.decoder.decode(JSONValue.self, from: data)
    #expect(json["type"] == .string("req"))
    #expect(json["seq"] == .number(0))
    #expect(json["method"] == .string("connection.features"))
    #expect(json["params"]?["features"] == .array([.string("image_refs")]))
  }

  @Test("a tool result image keeps its hash and size, and reads without them from older hosts")
  func toolResultImage() throws {
    let new = Data(
      #"{"type":"image","image_id":"i1","media_type":"image/png","sha256":"ab","bytes":12,"width":3,"height":4}"#.utf8)
    let block = try ProtocolCodec.decoder.decode(RemoteToolResultBlock.self, from: new)
    #expect(
      block
        == .image(RemoteImageRef(imageId: "i1", mediaType: "image/png", sha256: "ab", bytes: 12, width: 3, height: 4)))
    let again = try ProtocolCodec.decoder.decode(
      RemoteToolResultBlock.self, from: ProtocolCodec.encoder.encode(block))
    #expect(again == block)

    let old = Data(#"{"type":"image","image_id":"i1","media_type":"image/png","width":"wide"}"#.utf8)
    let legacy = try ProtocolCodec.decoder.decode(RemoteToolResultBlock.self, from: old)
    #expect(legacy == .image(RemoteImageRef(imageId: "i1", mediaType: "image/png")))
  }
}
