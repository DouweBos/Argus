import ArgusCore
import Foundation
import UIKit

/// APNs registration and the two relay keys this device mints.
enum PushTokens {
  /// The keys alone, as stored before they could be rotated.
  private static let relayKeysAccount = "argus.push.keys"
  private static let keyRingAccount = "argus.push.ring"
  /// Where keys stored before relays were remembered were registered.
  private static let defaultRelay = "https://houwert.dev/argus/push"

  static var environment: String {
    #if DEBUG
      // Debug builds get sandbox tokens; the relay corrects a wrong guess, so
      // this only ever costs one wasted round trip.
      "sandbox"
    #else
      "production"
    #endif
  }

  @MainActor private static var tokenContinuation: CheckedContinuation<String?, Never>?
  @MainActor private static var cachedToken: String?

  /// Called by the app delegate once APNs answers.
  @MainActor
  static func received(token: Data?) {
    cachedToken = token?.map { String(format: "%02x", $0) }.joined()
    tokenContinuation?.resume(returning: cachedToken)
    tokenContinuation = nil
  }

  @MainActor
  static func authorizationStatus() async -> UNAuthorizationStatus {
    await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
  }

  @MainActor
  static func isAuthorized() async -> Bool {
    let status = await UNUserNotificationCenter.current().notificationSettings()
      .authorizationStatus
    return status == .authorized || status == .provisional
  }

  @MainActor
  static func deviceToken() async -> String? {
    if let cachedToken { return cachedToken }
    guard await isAuthorized() else { return nil }

    // A second caller arriving mid-flight must not strand the first by
    // replacing its continuation, and must not resume it twice either.
    if let pending = tokenContinuation {
      tokenContinuation = nil
      pending.resume(returning: nil)
    }

    UIApplication.shared.registerForRemoteNotifications()
    return await withCheckedContinuation { continuation in
      tokenContinuation = continuation
      // A simulator never answers; don't leave the caller hanging on it.
      Task {
        try? await Task.sleep(for: .seconds(5))
        guard let pending = tokenContinuation else { return }
        tokenContinuation = nil
        pending.resume(returning: cachedToken)
      }
    }
  }

  private static func readRing() -> RelayKeyRing? {
    if let stored = KeychainBlob.read(account: keyRingAccount),
      let ring = try? JSONDecoder().decode(RelayKeyRing.self, from: stored)
    {
      return ring
    }
    guard let stored = KeychainBlob.read(account: relayKeysAccount),
      let decoded = try? JSONDecoder().decode([String: String].self, from: stored),
      let pushKey = decoded["pushKey"], let authKey = decoded["authKey"]
    else { return nil }
    return RelayKeyRing(current: RelayKeys(pushKey: pushKey, authKey: authKey), relays: [defaultRelay])
  }

  /// The sealing key is copied into the shared App Group every time, because
  /// the notification extension is a separate process and that container is
  /// the only place it can read from.
  private static func writeRing(_ ring: RelayKeyRing) {
    if let data = try? JSONEncoder().encode(ring) {
      KeychainBlob.write(data, account: keyRingAccount)
    }
    KeychainBlob.delete(account: relayKeysAccount)
    ArgusSeal.storePushKey(ring.current.pushKey)
  }

  private static func updateRing(_ change: (inout RelayKeyRing) -> Void) -> RelayKeyRing {
    var ring = readRing() ?? RelayKeyRing(current: .mint())
    change(&ring)
    writeRing(ring)
    return ring
  }

  /// Minted once and kept until a computer is removed (see `rotateRelayKeys`).
  static func relayKeys() -> RelayKeys {
    if let ring = readRing() {
      ArgusSeal.storePushKey(ring.current.pushKey)
      return ring.current
    }
    return updateRing { _ in }.current
  }

  /// Every computer this phone paired with holds the current keys, so one that
  /// is removed could keep pushing with them. New keys stop it: the extension
  /// only opens what's sealed with the new push key, and the old auth key is
  /// queued to be revoked at each relay (`settleRetiredKeys`).
  static func rotateRelayKeys() {
    guard readRing() != nil else { return }
    _ = updateRing { $0.rotate() }
  }

  /// Relays this install registered with.
  static var knownRelays: [String] { readRing()?.relays ?? [] }

  static func forgetRelayKeys() {
    KeychainBlob.delete(account: relayKeysAccount)
    KeychainBlob.delete(account: keyRingAccount)
    ArgusSeal.clearPushKey()
  }

  /// Move this token at `relayURL` onto the current auth key and revoke the
  /// ones it replaced. Each old key signs for the new one, since the relay only
  /// adds a key to a token on a signature from one it already holds.
  static func settleRetiredKeys(relayURL: String, token: String) async {
    guard let ring = readRing() else { return }
    for retired in ring.retired[relayURL] ?? [] {
      _ = await registerWithRelay(
        relayURL: relayURL, token: token, authKey: ring.current.authKey, proveWith: retired)
      if await revokeAtRelay(relayURL: relayURL, token: token, authKey: retired) {
        _ = updateRing { $0.revoked(retired, at: relayURL) }
      }
    }
  }

  private static func relayEndpoint(_ relayURL: String, _ action: String) -> URL? {
    var trimmed = relayURL
    while trimmed.hasSuffix("/") { trimmed.removeLast() }
    return URL(string: "\(trimmed)/\(action)")
  }

  private static func revokeAtRelay(relayURL: String, token: String, authKey: String) async -> Bool {
    guard let url = relayEndpoint(relayURL, "revoke") else { return false }
    let ts = Int(Date().timeIntervalSince1970 * 1000)
    guard
      let signature = RelaySigning.signature(
        authKey: authKey, action: "revoke", service: "apns", token: token, timestamp: ts, body: "")
    else { return false }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue(signature, forHTTPHeaderField: "x-argus-auth")
    request.httpBody = try? JSONSerialization.data(withJSONObject: [
      "token": token, "service": "apns", "ts": ts,
    ])
    guard let (_, response) = try? await URLSession.shared.data(for: request),
      let http = response as? HTTPURLResponse
    else { return false }
    return (200..<300).contains(http.statusCode)
  }

  enum RelayResult { case ok, conflict, failed }

  /// `proveWith`: a key the relay already holds for this token, signing for a new one.
  static func registerWithRelay(
    relayURL: String, token: String, authKey: String, proveWith: String? = nil
  ) async -> RelayResult {
    guard let url = relayEndpoint(relayURL, "register") else { return .failed }
    let ts = Int(Date().timeIntervalSince1970 * 1000)

    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    if let proveWith,
      let signature = RelaySigning.signature(
        authKey: proveWith, action: "register", service: "apns", token: token, timestamp: ts, body: authKey)
    {
      request.setValue(signature, forHTTPHeaderField: "x-argus-auth")
    }
    request.httpBody = try? JSONSerialization.data(withJSONObject: [
      "token": token,
      "service": "apns",
      "auth_key": authKey,
      "ts": ts,
    ])

    guard let (_, response) = try? await URLSession.shared.data(for: request),
      let http = response as? HTTPURLResponse
    else { return .failed }
    if (200..<300).contains(http.statusCode) {
      _ = updateRing { $0.registered(with: relayURL) }
      return .ok
    }
    // A previous install claimed this token and we no longer hold its key.
    // The relay expires registrations, so this resolves itself.
    return http.statusCode == 409 ? .conflict : .failed
  }
}

/// Small Keychain blob store for secrets that aren't the pairing set.
enum KeychainBlob {
  private static let service = "dev.houwert.argus"

  private static func query(_ account: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
    ]
  }

  static func read(account: String) -> Data? {
    var q = query(account)
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess else { return nil }
    return item as? Data
  }

  static func write(_ data: Data, account: String) {
    let attributes: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    if SecItemUpdate(query(account) as CFDictionary, attributes as CFDictionary)
      == errSecItemNotFound
    {
      SecItemAdd(query(account).merging(attributes) { $1 } as CFDictionary, nil)
    }
  }

  static func delete(account: String) {
    SecItemDelete(query(account) as CFDictionary)
  }
}
