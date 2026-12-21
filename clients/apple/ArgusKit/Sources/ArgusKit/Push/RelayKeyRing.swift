import CryptoKit
import Foundation

/// The two keys this install hands to computers: one seals notifications, the
/// other proves senders to the push relay. 32 bytes each, base64.
public struct RelayKeys: Codable, Equatable, Sendable {
  public var pushKey: String
  public var authKey: String

  public init(pushKey: String, authKey: String) {
    self.pushKey = pushKey
    self.authKey = authKey
  }

  public static func mint() -> RelayKeys {
    RelayKeys(pushKey: randomKey(), authKey: randomKey())
  }

  private static func randomKey() -> String {
    ArgusBase64.encode(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
  }
}

/// This install's relay keys, plus the keys it stopped using and still has to
/// take back from each relay. Every computer the phone ever paired with holds
/// the current keys, so dropping one means minting new ones: the old auth key
/// is then revoked at every relay it was registered with.
public struct RelayKeyRing: Codable, Equatable, Sendable {
  public var current: RelayKeys
  /// Relay URL → auth keys replaced but not yet revoked there.
  public var retired: [String: [String]]
  /// Every relay this install registered with.
  public var relays: [String]

  public init(current: RelayKeys, retired: [String: [String]] = [:], relays: [String] = []) {
    self.current = current
    self.retired = retired
    self.relays = relays
  }

  /// Fresh keys; the old auth key is queued for revoking at every known relay.
  public mutating func rotate(to next: RelayKeys = .mint()) {
    for relay in relays {
      retired[relay, default: []].append(current.authKey)
    }
    current = next
  }

  public mutating func registered(with relay: String) {
    if !relays.contains(relay) { relays.append(relay) }
  }

  /// The relay acknowledged revoking `authKey`.
  public mutating func revoked(_ authKey: String, at relay: String) {
    retired[relay]?.removeAll { $0 == authKey }
    if retired[relay]?.isEmpty == true { retired[relay] = nil }
  }
}

/// Request signatures the push relay checks. Must match `signingString` there.
public enum RelaySigning {
  public static func signature(
    authKey: String, action: String, service: String, token: String, timestamp: Int, body: String
  ) -> String? {
    guard let key = ArgusBase64.decode(authKey) else { return nil }
    let digest = SHA256.hash(data: Data(body.utf8)).map { String(format: "%02x", $0) }.joined()
    let message = [action, service, token, String(timestamp), digest].joined(separator: "\n")
    let mac = HMAC<SHA256>.authenticationCode(for: Data(message.utf8), using: SymmetricKey(data: key))
    return ArgusBase64.encode(Data(mac))
  }
}
