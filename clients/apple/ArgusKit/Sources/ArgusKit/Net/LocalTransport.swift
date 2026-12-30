import Foundation
import Network

/// The Mac app's channel to the host it supervises: the host's Unix socket
/// (`$ARGUS_HOME/host.sock`, mode 0600). No Noise and no pairing — owning the
/// socket file is the authentication — but the same envelopes and frame tags
/// as the gateway, so everything above this is shared with the phone.
///
/// Frames are length-prefixed (u32 big-endian) because a socket is a stream.
/// Reconnects on its own: the supervisor restarts a crashed host, and the UI
/// should simply come back.
public actor LocalTransport {
  private static let tagJSON: UInt8 = 0x00
  private static let tagMedia: UInt8 = 0x01
  private static let maxFrame = 64 * 1024 * 1024
  public static let requestTimeout: Duration = .seconds(30)
  /// Commands that legitimately wait longer: a simulator boot waits for the
  /// device to come up, and an EAS Simulator session takes minutes to start.
  /// A guide question or a blueprint draft has Claude read the code first.
  static let longRequests: [String: Duration] = [
    "boot_simulator": .seconds(16 * 60),
    RemoteMethod.reviewGuidesAsk.rawValue: .seconds(4 * 60),
    ArgusProtocol.Methods.BlueprintsDraft.name: .seconds(11 * 60),
    ArgusProtocol.Methods.BlueprintsRevise.name: .seconds(11 * 60),
  ]
  /// How long `method` gets to answer, at least `requested`.
  public static func timeout(for method: String, requested: Duration = requestTimeout) -> Duration {
    max(requested, longRequests[method] ?? requested)
  }

  private static let maxBackoff: Duration = .seconds(5)

  public let path: String
  private let queue = DispatchQueue(label: "argus.local-transport")
  private var connection: NWConnection?
  private var buffer = Data()
  private var sendSeq = 0
  private var recvSeq = -1
  private var pending: [String: CheckedContinuation<ResponseEnvelope, Error>] = [:]
  private var continuation: AsyncStream<Transport.Event>.Continuation?
  private var lastState: Transport.State = .offline
  private var closedByUs = false
  private var backoff: Duration = .milliseconds(200)
  /// Bumped per connection so callbacks from a dead one are ignored.
  private var generation = 0
  /// The host's app version once asked; `.some(nil)` while asking or unknown.
  private var hostVersion: String??

  public init(path: String) {
    self.path = path
  }

  public var state: Transport.State { lastState }

  /// Begin connecting; the stream lives across reconnects.
  public func start() -> AsyncStream<Transport.Event> {
    let (stream, continuation) = AsyncStream<Transport.Event>.makeStream()
    self.continuation = continuation
    closedByUs = false
    open()
    return stream
  }

  public func disconnect() {
    closedByUs = true
    connection?.cancel()
    connection = nil
    reset()
    setState(.offline)
    continuation?.finish()
    continuation = nil
  }

  private func setState(_ state: Transport.State) {
    guard state != lastState else { return }
    lastState = state
    continuation?.yield(.state(state))
  }

  private func reset() {
    hostVersion = nil
    buffer = Data()
    sendSeq = 0
    recvSeq = -1
    for (_, cont) in pending {
      cont.resume(throwing: Transport.TransportError.notReady)
    }
    pending.removeAll()
  }

  private func open() {
    guard !closedByUs else { return }
    generation += 1
    let current = generation
    setState(.connecting)
    let connection = NWConnection(to: .unix(path: path), using: .tcp)
    self.connection = connection
    connection.stateUpdateHandler = { [weak self] state in
      Task { await self?.onState(state, generation: current) }
    }
    connection.start(queue: queue)
  }

  private func onState(_ state: NWConnection.State, generation current: Int) {
    guard current == generation else { return }
    switch state {
    case .ready:
      backoff = .milliseconds(200)
      declareFeatures()
      setState(.ready)
      receive(generation: current)
    case .failed, .cancelled, .waiting:
      dropped(generation: current)
    default:
      break
    }
  }

  private func dropped(generation current: Int) {
    guard current == generation, !closedByUs else { return }
    connection?.cancel()
    connection = nil
    reset()
    setState(.offline)
    let delay = backoff
    backoff = min(backoff * 2, Self.maxBackoff)
    Task { [weak self] in
      try? await Task.sleep(for: delay)
      await self?.reopen(after: current)
    }
  }

  private func reopen(after current: Int) {
    guard current == generation, connection == nil else { return }
    open()
  }

  private func receive(generation current: Int) {
    connection?.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) {
      [weak self] data, _, isComplete, error in
      Task {
        await self?.onReceive(data, isComplete: isComplete, error: error, generation: current)
      }
    }
  }

  private func onReceive(
    _ data: Data?, isComplete: Bool, error: NWError?, generation current: Int
  ) {
    guard current == generation else { return }
    if let data, !data.isEmpty {
      buffer.append(data)
      drainFrames()
    }
    if isComplete || error != nil {
      dropped(generation: current)
      return
    }
    receive(generation: current)
  }

  private func drainFrames() {
    while buffer.count >= 4 {
      let start = buffer.startIndex
      let length = buffer[start..<start + 4].reduce(0) { ($0 << 8) | Int($1) }
      guard length <= Self.maxFrame else {
        dropped(generation: generation)
        return
      }
      guard buffer.count >= 4 + length else { return }
      let frame = buffer[(start + 4)..<(start + 4 + length)]
      buffer = Data(buffer[(start + 4 + length)...])
      handle(Data(frame))
    }
  }

  private func handle(_ plain: Data) {
    guard let tag = plain.first else { return }
    let body = plain.dropFirst()
    if tag == Self.tagMedia {
      continuation?.yield(.media(Data(body)))
      return
    }
    guard tag == Self.tagJSON, let frame = try? ProtocolCodec.decodeFrame(Data(body)) else {
      return
    }
    switch frame {
    case .response(let res):
      guard res.seq > recvSeq else { return }
      recvSeq = res.seq
      pending.removeValue(forKey: res.id)?.resume(returning: res)
    case .event(let evt):
      guard evt.seq > recvSeq else { return }
      recvSeq = evt.seq
      continuation?.yield(.event(evt))
    case .unknown:
      break
    }
  }

  /// Sent ahead of anything a store asks, so transcripts come in the shape this client reads.
  private func declareFeatures() {
    guard let data = ClientFeatures.request(seq: sendSeq) else { return }
    sendSeq += 1
    write(data)
  }

  private func write(_ json: Data) {
    guard let connection else { return }
    var frame = Data(capacity: 5 + json.count)
    let length = UInt32(1 + json.count).bigEndian
    withUnsafeBytes(of: length) { frame.append(contentsOf: $0) }
    frame.append(Self.tagJSON)
    frame.append(json)
    connection.send(content: frame, completion: .contentProcessed { _ in })
  }

  // MARK: Requests

  @discardableResult
  public func request<Params: Encodable, Result: Decodable>(
    _ method: RemoteMethod, _ params: Params, as _: Result.Type = Result.self,
    timeout: Duration = LocalTransport.requestTimeout
  ) async throws -> Result {
    try await send(method.rawValue, params, as: Result.self, timeout: timeout)
  }

  @discardableResult
  public func request<C: RemoteCommand>(
    _: C.Type, _ params: C.Params, timeout: Duration = LocalTransport.requestTimeout
  ) async throws -> C.Result {
    try await send(C.name, params, as: C.Result.self, timeout: timeout)
  }

  /// A method by name — the local-only `ui.*` methods have no generated type.
  @discardableResult
  public func request<Params: Encodable, Result: Decodable>(
    method: String, _ params: Params, as _: Result.Type = Result.self,
    timeout: Duration = LocalTransport.requestTimeout
  ) async throws -> Result {
    try await send(method, params, as: Result.self, timeout: timeout)
  }

  /// A command plus the response's place in the host's one sequence of
  /// events and responses: an event with a lower `seq` was sent before it.
  /// Lets a client stitch a snapshot onto the live events that follow it.
  public func sequencedRequest<Params: Encodable, Result: Decodable>(
    method: String, _ params: Params, as _: Result.Type
  ) async throws -> (result: Result, seq: Int) {
    let response = try await exchange(method, params, timeout: Self.requestTimeout)
    return (try ProtocolCodec.convert(response.ok ?? .null, to: Result.self), response.seq)
  }

  private func send<Params: Encodable, Result: Decodable>(
    _ method: String, _ params: Params, as _: Result.Type, timeout: Duration
  ) async throws -> Result {
    let response = try await exchange(method, params, timeout: timeout)
    return try ProtocolCodec.convert(response.ok ?? .null, to: Result.self)
  }

  private func exchange<Params: Encodable>(
    _ method: String, _ params: Params, timeout: Duration
  ) async throws -> ResponseEnvelope {
    guard lastState == .ready else { throw Transport.TransportError.notReady }
    let json = try ProtocolCodec.decoder.decode(JSONValue.self, from: ProtocolCodec.encoder.encode(params))
    let timeout = Self.timeout(for: method, requested: timeout)

    let response = try await withThrowingTaskGroup(of: ResponseEnvelope.self) { group in
      group.addTask { [weak self] in
        guard let self else { throw Transport.TransportError.notReady }
        return try await self.awaitResponse(method, json)
      }
      group.addTask {
        try await Task.sleep(for: timeout)
        throw Transport.TransportError.timedOut
      }
      guard let first = try await group.next() else { throw Transport.TransportError.timedOut }
      group.cancelAll()
      return first
    }
    if let error = response.error {
      guard let method = error.unsupportedMethod else { throw Transport.TransportError.gateway(error) }
      throw Transport.TransportError.unsupported(method: method, hostVersion: await knownHostVersion())
    }
    return response
  }

  /// Asked once per connection, the first time the host turns out too old.
  private func knownHostVersion() async -> String? {
    if let hostVersion { return hostVersion }
    hostVersion = .some(nil)
    let response = try? await exchange(
      Transport.TransportError.versionCommand, EmptyParams(), timeout: Self.requestTimeout)
    let version = response?.ok?.stringValue
    hostVersion = version
    return version
  }

  /// Numbered in the same actor turn it's written in: the host drops a frame
  /// whose `seq` is behind the last one it read.
  private func awaitResponse(_ method: String, _ params: JSONValue) async throws -> ResponseEnvelope {
    let id = "r\(sendSeq)"
    let data = try ProtocolCodec.encoder.encode(RequestEnvelope(seq: sendSeq, id: id, method: method, params: params))
    sendSeq += 1
    return try await withTaskCancellationHandler {
      try await withCheckedThrowingContinuation { continuation in
        pending[id] = continuation
        write(data)
      }
    } onCancel: {
      Task { await self.cancel(id) }
    }
  }

  private func cancel(_ id: String) {
    pending.removeValue(forKey: id)?.resume(throwing: CancellationError())
  }

  public func subscribe(agentId: String, on: Bool) {
    guard lastState == .ready else { return }
    let envelope = SubscribeEnvelope(
      seq: sendSeq, action: on ? "subscribe" : "unsubscribe", agentId: agentId)
    sendSeq += 1
    guard let data = try? ProtocolCodec.encoder.encode(envelope) else { return }
    write(data)
  }
}
