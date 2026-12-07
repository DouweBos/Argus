@testable import ArgusCore
import Foundation
import Testing

/// Members know which app they are: a device joins with its app signed by its
/// own key, approvers check that signature and copy it verbatim, and a
/// computer link waits until the computer confirms the code too.
@MainActor
@Suite("Account member apps")
struct AccountMemberAppTests {
  typealias TestKey = AccountStoreTests.TestKey

  let service = FakeAccountService()
  let auth = FakeAccountAuth()
  let phone = TestKey(1)
  static let runner = AccountMemberAppIdentity(id: "proteus", label: "Proteus runner")

  func makeStore(app: AccountMemberAppIdentity = .argus, vault: AccountVault = .empty) -> AccountStore {
    AccountStore(
      auth: auth, vault: MemoryAccountVault(vault), deviceKind: "ios", deviceName: { "Studio" }, app: app,
      baseURL: URL(string: "https://example.test/argus/account/v1")!, http: service.http,
      joinPollInterval: .seconds(3600), subjectPollInterval: .milliseconds(5))
  }

  func genesis() -> AccountEntry {
    try! AccountEntryBuilder.make(
      accountId: service.accountId, epoch: 0, head: nil, signer: phone.signer,
      .genesis(member: phone.device("Phone")))
  }

  func phoneApproves(_ requestId: String, member: AccountMember, proof: String, commit: String) throws {
    let head = AccountHead(seq: service.log.count - 1, hash: service.headHash)
    service.inject(
      try AccountEntryBuilder.make(
        accountId: service.accountId, epoch: 0, head: head, signer: phone.signer,
        .addDevice(member: member, requestId: requestId, sasCommit: commit, proof: proof)))
    service.setJoinStatus(requestId, "approved")
  }

  /// A new device asks to join as `app`, the phone picks it up, the code is confirmed here.
  func joining(as app: AccountMemberAppIdentity) async throws -> (AccountStore, String, AccountSas, FakeAccountService.JoinRequest) {
    service.seed([genesis()])
    let store = makeStore(app: app)
    await store.start()
    await store.signIn(with: .github)
    let requestId = try #require(service.joinIds.first)
    let request = try #require(service.join(requestId))
    let head = service.pickUp(requestId, by: phone.id, signPub: phone.signPub)
    await store.pollJoin()
    #expect(store.join == .compare(sas: store.joinSas ?? "", approverName: "Phone", approverApp: "Argus"))
    let sas = try AccountSas.compute(
      .init(
        accountId: service.accountId, epoch: 0, headHash: head.hash, approverSignPub: phone.signPub,
        subjectSignPub: request.member.signPub, subjectNoisePub: request.member.noisePub, requestId: requestId))
    await store.confirmJoinCode()
    return (store, requestId, sas, request)
  }

  func readyPhone() async -> AccountStore {
    service.seed([genesis()])
    auth.signedIn = true
    let state = AccountLog.verify(service.log).state!
    let store = makeStore(vault: AccountVault(keys: phone.deviceKeys, root: state.root, entries: service.log))
    await store.start()
    return store
  }

  @Test("a device joins with its app signed, and the log keeps it")
  func joinsAsApp() async throws {
    let (store, requestId, sas, request) = try await joining(as: Self.runner)
    #expect(request.member.app?.id == "proteus")
    #expect(request.member.app?.label == "Proteus runner")
    #expect(request.member.appVerified)

    try phoneApproves(requestId, member: request.member, proof: request.proof, commit: sas.commit)
    await store.pollJoin()
    #expect(store.phase == .ready)
    let own = try #require(store.members.first { $0.id == request.member.id })
    #expect(own.title == "Proteus runner on Studio")
  }

  @Test("an approval that records another app fails like a code that doesn't match")
  func wrongAppRefused() async throws {
    let (store, requestId, sas, request) = try await joining(as: Self.runner)
    var stripped = request.member
    stripped.app = nil
    try phoneApproves(requestId, member: stripped, proof: request.proof, commit: sas.commit)
    await store.pollJoin()
    #expect(store.phase == .awaitingApproval)
    #expect(store.join == .failed(AccountStore.wrongAppMessage))
  }

  @Test("an Argus device joins signed as Argus")
  func argusByDefault() async throws {
    let (_, _, _, request) = try await joining(as: .argus)
    #expect(request.member.app?.id == "argus")
    #expect(request.member.app?.label == nil)
    #expect(request.member.appVerified)
  }

  @Test("a request whose app its key didn't sign is never listed; a good one is copied verbatim")
  func approverChecksApp() async throws {
    let store = await readyPhone()
    let tablet = TestKey(5)
    let member = try tablet.device("Tablet").signingApp(Self.runner, seed: tablet.seed)
    var relabelled = member
    relabelled.app?.label = "Argus"
    let forger = TestKey(6)
    let forged = try forger.device("Forged").signingApp(Self.runner, seed: forger.seed)
    var forgedRelabelled = forged
    forgedRelabelled.app?.label = "Argus"
    service.addJoin(member: forgedRelabelled, proof: forger.proof(forgedRelabelled))
    let requestId = service.addJoin(member: member, proof: tablet.proof(member))

    await store.refreshRequests()
    #expect(store.requests.map(\.requestId) == [requestId])

    await store.approve(try #require(store.requests.first))
    guard case .confirm(_, "Tablet", .device, "Proteus runner") = store.approval else {
      Issue.record("expected the code with the app, got \(store.approval)")
      return
    }
    await store.confirmApproval()
    #expect(store.approval == .done(name: "Tablet", role: .device, app: "Proteus runner"))
    #expect(store.state?.liveMember(member.id)?.member.app == member.app)
  }

  @Test("adding a computer waits for it to confirm the code")
  func linkWaitsForComputer() async throws {
    let store = await readyPhone()
    let mini = TestKey(2)
    let host = try mini.host("Mini").signingApp(Self.runner, seed: mini.seed)
    service.addLink(
      requestId: "req-1", userCode: "WDJB-MJHT",
      subject: AccountLinkSubject(host: host, proofs: [host.id: mini.proof(host)]))
    service.setSubjectConfirmed("req-1", false)

    await store.link(code: "WDJB-MJHT")
    guard case .confirm(_, "Mini", "Proteus runner") = store.link else {
      Issue.record("expected the code with the app, got \(store.link)")
      return
    }
    let confirming = Task { await store.confirmLink() }
    #expect(await eventually { store.link == .awaitingSubject(hostName: "Mini", app: "Proteus runner") })
    #expect(store.state?.liveMember(host.id)?.member.appLabel == "Proteus runner")

    service.setSubjectConfirmed("req-1", true)
    await confirming.value
    #expect(store.link == .done(hostName: "Mini", app: "Proteus runner"))
  }

  @Test("leaving while the computer confirms stops waiting")
  func linkWaitCancelled() async throws {
    let store = await readyPhone()
    let mini = TestKey(2)
    let host = mini.host("Mini")
    service.addLink(
      requestId: "req-2", userCode: "BCDF-GHJK",
      subject: AccountLinkSubject(host: host, proofs: [host.id: mini.proof(host)]))
    service.setSubjectConfirmed("req-2", false)
    await store.link(code: "BCDF-GHJK")
    let confirming = Task { await store.confirmLink() }
    #expect(await eventually { store.link == .awaitingSubject(hostName: "Mini", app: "Argus") })
    store.resetLink()
    await confirming.value
    #expect(store.link == .idle)
  }
}

extension AccountMemberAppTests {
  @Test("a client only offers the hosts of its own app", arguments: [false, true])
  func ownAppHosts(asRunner: Bool) async throws {
    let mini = TestKey(2)
    let runner = TestKey(3)
    let runnerHost = try runner.host("Runner").signingApp(Self.runner, seed: runner.seed)
    let g = genesis()
    let addMini = try AccountEntryBuilder.make(
      accountId: service.accountId, epoch: 0, head: AccountHead(seq: 0, hash: g.hash), signer: phone.signer,
      .addHost(member: mini.host("Mini"), requestId: "", sasCommit: "", proof: mini.proof(mini.host("Mini"))))
    let addRunner = try AccountEntryBuilder.make(
      accountId: service.accountId, epoch: 0, head: AccountHead(seq: 1, hash: addMini.hash), signer: phone.signer,
      .addHost(member: runnerHost, requestId: "", sasCommit: "", proof: runner.proof(runnerHost)))
    let entries = [g, addMini, addRunner]
    let state = try #require(AccountLog.verify(entries).state)
    service.seed(entries)
    auth.signedIn = true
    let store = makeStore(
      app: asRunner ? Self.runner : .argus,
      vault: AccountVault(keys: phone.deviceKeys, root: state.root, entries: entries))
    var published: [DeviceIdentity] = []
    store.onHostsChanged = { published = $0 }
    await store.start()
    let own = asRunner ? runnerHost.id : mini.id
    #expect(Set(store.hosts.map(\.id)) == [mini.id, runnerHost.id])
    #expect(store.ownAppHosts.map(\.id) == [own])
    #expect(published.map(\.accountHostId) == [own])
  }
}

extension AccountStore {
  /// The code a joining device shows, for asserting on `join`.
  fileprivate var joinSas: String? { pendingJoin?.sas?.sas }
}
