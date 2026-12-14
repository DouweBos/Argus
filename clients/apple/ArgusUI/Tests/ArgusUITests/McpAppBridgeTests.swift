import ArgusKit
import Foundation
import Testing

@testable import ArgusUI

@Suite("McpAppBridge")
struct McpAppBridgeTests {
  let context = McpAppBridge.Context(dark: true, platform: "desktop", hostVersion: "1.0")

  func call(status: String, result: String? = nil) -> RemoteToolCall {
    let blocks = result.map { #"[{"type":"text","text":\#(String(decoding: try! JSONEncoder().encode($0), as: UTF8.self))}]"# } ?? "[]"
    let json = #"{"id":"t1","name":"mcp__draw__draw","input":{"shape":"circle"},"result_blocks":\#(blocks),"status":"\#(status)"}"#
    return try! JSONDecoder().decode(RemoteToolCall.self, from: Data(json.utf8))
  }

  func decode(_ output: McpAppBridge.Output) -> [String: JSONValue] {
    guard case .send(let json) = output else { return [:] }
    return (try? JSONDecoder().decode(JSONValue.self, from: Data(json.utf8)).objectValue) ?? [:]
  }

  @Test("answers ui/initialize with the host's theme and the view's protocol version")
  func initialize() {
    var bridge = McpAppBridge()
    let out = bridge.receive(
      #"{"jsonrpc":"2.0","id":1,"method":"ui/initialize","params":{"protocolVersion":"2026-01-26"}}"#,
      call: call(status: "running"), context: context)
    let result = decode(out[0])["result"]?.objectValue
    #expect(result?["protocolVersion"]?.stringValue == "2026-01-26")
    #expect(result?["hostContext"]?.objectValue?["theme"]?.stringValue == "dark")
  }

  @Test("refuses tool calls and every other request from the view")
  func refusesCalls() {
    var bridge = McpAppBridge()
    let out = bridge.receive(
      #"{"jsonrpc":"2.0","id":"x","method":"tools/call","params":{"name":"draw"}}"#,
      call: call(status: "done"), context: context)
    let message = decode(out[0])
    #expect(message["id"]?.stringValue == "x")
    #expect(message["error"]?.objectValue?["message"]?.stringValue == McpAppBridge.refusal)
  }

  @Test("sends the input once initialized, and the result once the call has one, each once")
  func sendsInputThenResult() {
    var bridge = McpAppBridge()
    #expect(bridge.update(call: call(status: "running")).isEmpty)
    let first = bridge.receive(
      #"{"jsonrpc":"2.0","method":"ui/notifications/initialized"}"#, call: call(status: "running"), context: context)
    #expect(first.count == 1)
    #expect(decode(first[0])["method"]?.stringValue == "ui/notifications/tool-input")
    #expect(decode(first[0])["params"]?.objectValue?["arguments"]?.objectValue?["shape"]?.stringValue == "circle")

    let done = call(status: "done", result: #"{"nodes":3}"#)
    let second = bridge.update(call: done)
    #expect(second.count == 1)
    let params = decode(second[0])["params"]?.objectValue
    #expect(decode(second[0])["method"]?.stringValue == "ui/notifications/tool-result")
    #expect(params?["structuredContent"]?.objectValue?["nodes"]?.numberValue == 3)
    #expect(bridge.update(call: done).isEmpty)
  }

  @Test("resizes to the height the view reports")
  func resize() {
    var bridge = McpAppBridge()
    let out = bridge.receive(
      #"{"jsonrpc":"2.0","method":"ui/notifications/size-changed","params":{"width":300,"height":412}}"#,
      call: call(status: "done"), context: context)
    #expect(out == [McpAppBridge.Output.resize(412)])
  }
}

@Suite("McpAppPage")
struct McpAppPageTests {
  @Test("puts the policy first in the head, not in a header element")
  func injectsIntoHead() {
    let doc = McpAppPage.document(
      html: "<!doctype html><html><header></header><head><title>x</title></head></html>", connectDomains: [],
      resourceDomains: [])
    #expect(doc.contains("<head><meta http-equiv=\"Content-Security-Policy\""))
    #expect(doc.contains("name=\"viewport\""))
  }

  @Test("keeps the view's own viewport")
  func keepsViewport() {
    let doc = McpAppPage.document(
      html: "<head><meta name=viewport content=\"width=400\"></head>", connectDomains: [], resourceDomains: [])
    #expect(!doc.contains("width=device-width"))
  }

  @Test("allows only declared origins and drops anything that could add a directive")
  func policy() {
    let csp = McpAppPage.csp(
      connect: ["https://api.example.com", "https://x; script-src *"],
      resources: ["https://*.cdn.example.com:8443", "'unsafe-hashes'"])
    #expect(csp.contains("connect-src https://api.example.com;"))
    #expect(csp.contains("https://*.cdn.example.com:8443"))
    #expect(!csp.contains("script-src *"))
    #expect(!csp.contains("unsafe-hashes"))
    #expect(McpAppPage.csp(connect: [], resources: []).contains("connect-src 'none'"))
  }
}
