import ArgusKit
import Foundation

/// Approving a waiting computer or device from this one (§5.4): the same code
/// comparison as a typed link, for requests the account lists.
public enum ApprovalFlow: Equatable, Sendable {
  case idle
  case working(String)
  /// Compare `sas` with the code on `name` (running `app`) before confirming.
  case confirm(sas: String, name: String, role: AccountMember.Role, app: String)
  /// Added here; the computer still has to confirm the code on its side.
  case awaitingSubject(name: String, app: String)
  case done(name: String, role: AccountMember.Role, app: String)
  case failed(String)
}

extension AccountStore {
  /// Re-read who is waiting. Requests whose keys don't vouch for themselves,
  /// and this device's own, are never shown.
  public func refreshRequests() async {
    guard !galleryFrozen else { return }
    guard phase == .ready, let keys = vault.keys else {
      if !requests.isEmpty { requests = [] }
      return
    }
    guard let fetched = try? await client.joinRequests() else { return }
    let next = fetched.filter { request in
      guard let subject = request.subject, let member = subject.member, subject.proven else { return false }
      return member.signPub != keys.signPub && state?.members[member.id] == nil
    }
    if next != requests { requests = next }
  }

  /// Become the approver of `request` and show the code to compare.
  public func approve(_ request: AccountJoinRequestInfo) async {
    guard !galleryFrozen else { return }
    guard phase == .ready, let subject = request.subject, let member = subject.member, subject.proven else {
      approval = .failed("That request can't be approved from here.")
      return
    }
    approval = .working("Checking \(member.name)")
    do {
      var pending = try await beginApproval(requestId: request.requestId, subject: subject, viaPairing: false)
      pending.expiresAt = request.expiresAt
      pendingApproval = pending
      approval = .confirm(sas: pending.sas.sas, name: member.name, role: member.role, app: member.appLabel)
    } catch {
      approval = .failed(Self.describe(error))
    }
  }

  /// "Codes match": put it on the account. A moved head shows a new code.
  public func confirmApproval() async {
    guard let pending = pendingApproval, let member = pending.subject.member else { return }
    approval = .working("Adding \(member.name)")
    do {
      if var again = try await writeApproval(pending) {
        again.expiresAt = pending.expiresAt
        pendingApproval = again
        approval = .confirm(sas: again.sas.sas, name: member.name, role: member.role, app: member.appLabel)
        return
      }
      pendingApproval = nil
      requests.removeAll { $0.requestId == pending.requestId }
      onEvent(member.role == .host ? .computerAdded(viaPairing: false) : .joinActed(action: .approved, role: .approver))
      if member.role == .host {
        approval = .awaitingSubject(name: member.name, app: member.appLabel)
        await waitForSubject(pending.requestId, expiresAt: pending.expiresAt)
        guard case .awaitingSubject = approval else { return }
      }
      approval = .done(name: member.name, role: member.role, app: member.appLabel)
      await refreshDirectory()
    } catch {
      approval = .failed(Self.describe(error))
    }
  }

  /// "Codes don't match", or the request isn't expected: refuse it.
  public func deny(_ requestId: String) async {
    if pendingApproval?.requestId == requestId {
      pendingApproval = nil
      approval = .idle
    }
    requests.removeAll { $0.requestId == requestId }
    do {
      try await client.deny(requestId: requestId)
      onEvent(.joinActed(action: .denied, role: .approver))
    } catch {
      self.error = Self.describe(error)
    }
  }

  public func denyApproval() async {
    guard let pending = pendingApproval else {
      approval = .idle
      return
    }
    await deny(pending.requestId)
  }

  public func resetApproval() {
    // A story's screen closing must not clear the next story's fill.
    guard !galleryFrozen else { return }
    pendingApproval = nil
    if case .awaitingSubject = approval { awaitingSubject = nil }
    approval = .idle
  }

  /// After writing a computer's `add_host`: wait until it confirms the code on
  /// its side (`subject_confirmed`), the request is gone, or it expires. A
  /// service that doesn't report it ends the wait at once.
  func waitForSubject(_ requestId: String, expiresAt: Double?) async {
    awaitingSubject = requestId
    defer { if awaitingSubject == requestId { awaitingSubject = nil } }
    var deadline = expiresAt ?? Double(nowMs()) + 10 * 60 * 1000
    while awaitingSubject == requestId, !Task.isCancelled {
      do {
        let status = try await client.joinStatus(requestId: requestId)
        guard let confirmed = status.subjectConfirmed, !confirmed,
          !["denied", "expired"].contains(status.status)
        else { return }
        if let expires = status.expiresAt { deadline = expires }
      } catch let error as AccountServiceError {
        // Refused or gone (an older service won't answer an approver): stop waiting.
        guard case .transport = error else { return }
      } catch {}
      guard Double(nowMs()) < deadline else { return }
      try? await Task.sleep(for: subjectPollInterval)
    }
  }

  // MARK: Members

  /// Rename a device or computer on the account.
  /// This device's own name (or the Mac's host) is a setting: the list edits that.
  public func rename(memberId: String, to name: String) async {
    guard let target = state?.liveMember(memberId) else { return }
    if isOwnMember(memberId) {
      await setName(name, source: .accountList)
      return
    }
    let clean = AccountDeviceKeys.memberName(name)
    guard clean != target.member.name else { return }
    error = nil
    do {
      try await appendWithRetry { [self] head in
        [try entry(head: head, .rename(memberId: memberId, name: clean))]
      }
      onEvent(.memberRenamed(role: target.member.role))
    } catch {
      self.error = Self.describe(error)
    }
  }
}
