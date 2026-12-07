import Foundation
import Testing

@testable import ArgusKit

/// A request's own timeout, against a socket that answers each request only
/// after `delay`.
struct LocalTransportTimeoutTests {
  @Test func longRequestsKeepTheirFloor() {
    #expect(LocalTransport.timeout(for: "state.hydrate") == LocalTransport.requestTimeout)
    #expect(LocalTransport.timeout(for: "state.hydrate", requested: .seconds(600)) == .seconds(600))
    #expect(LocalTransport.timeout(for: "boot_simulator", requested: .seconds(1)) == .seconds(16 * 60))
  }

  @Test func aShortTimeoutGivesUp() async throws {
    let host = try SlowHost(delay: .seconds(5))
    defer { host.stop() }
    let transport = try await host.connect()
    let start = ContinuousClock.now
    do {
      _ = try await transport.request(
        method: "slow.thing", EmptyParams(), as: JSONValue.self, timeout: .milliseconds(200))
      Issue.record("a request outlived its timeout")
    } catch Transport.TransportError.timedOut {}
    #expect(ContinuousClock.now - start < .seconds(3))
    await transport.disconnect()
  }

  @Test func aLongTimeoutWaitsForTheAnswer() async throws {
    let host = try SlowHost(delay: .milliseconds(600))
    defer { host.stop() }
    let transport = try await host.connect()
    let result = try await transport.request(
      method: "slow.thing", EmptyParams(), as: JSONValue.self, timeout: .seconds(10))
    #expect(result == .string("done"))
    await transport.disconnect()
  }
}

/// A minimal host on a Unix socket: replies `"done"` to every request after `delay`.
private final class SlowHost: @unchecked Sendable {
  let path = "/tmp/argus-lt-\(UUID().uuidString.prefix(8)).sock"
  private let listener: Int32
  private let delay: Duration

  init(delay: Duration) throws {
    self.delay = delay
    listener = socket(AF_UNIX, SOCK_STREAM, 0)
    var addr = sockaddr_un()
    addr.sun_family = sa_family_t(AF_UNIX)
    withUnsafeMutableBytes(of: &addr.sun_path) { raw in
      path.utf8CString.withUnsafeBytes { raw.copyMemory(from: $0) }
    }
    let bound = withUnsafePointer(to: &addr) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
        bind(listener, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
      }
    }
    guard bound == 0, listen(listener, 4) == 0 else { throw POSIXError(.EADDRINUSE) }
    Thread { [self] in serve() }.start()
  }

  func connect() async throws -> LocalTransport {
    let transport = LocalTransport(path: path)
    for await event in await transport.start() {
      if case .state(.ready) = event { break }
    }
    return transport
  }

  func stop() {
    close(listener)
    unlink(path)
  }

  private func serve() {
    let client = accept(listener, nil, nil)
    guard client >= 0 else { return }
    var on: Int32 = 1
    setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    var seq = 0
    while let frame = readFrame(client) {
      guard let request = try? JSONSerialization.jsonObject(with: frame.dropFirst()) as? [String: Any],
        let id = request["id"] as? String
      else { continue }
      let ns = delay.components.seconds * 1_000_000_000 + delay.components.attoseconds / 1_000_000_000
      Thread.sleep(forTimeInterval: Double(ns) / 1e9)
      let reply: [String: Any] = ["type": "res", "seq": seq, "id": id, "ok": "done"]
      seq += 1
      guard let body = try? JSONSerialization.data(withJSONObject: reply) else { continue }
      var out = Data()
      withUnsafeBytes(of: UInt32(1 + body.count).bigEndian) { out.append(contentsOf: $0) }
      out.append(0x00)
      out.append(body)
      _ = out.withUnsafeBytes { write(client, $0.baseAddress, $0.count) }
    }
    close(client)
  }

  private func readFrame(_ fd: Int32) -> Data? {
    guard let header = readExactly(fd, 4) else { return nil }
    let length = header.reduce(0) { ($0 << 8) | Int($1) }
    return readExactly(fd, length)
  }

  private func readExactly(_ fd: Int32, _ count: Int) -> Data? {
    var data = Data()
    var chunk = [UInt8](repeating: 0, count: max(count, 1))
    while data.count < count {
      let n = read(fd, &chunk, count - data.count)
      guard n > 0 else { return nil }
      data.append(contentsOf: chunk[0..<n])
    }
    return data
  }
}
