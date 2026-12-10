#if os(macOS)
  import AppKit
  import ArgusAuthBrowser
  import AuthenticationServices

  /// ClerkKit signs in through `ASWebAuthenticationSession`, which on the Mac hands the page
  /// to the default browser; Dia and Arc accept it and never load it. While `run` is going,
  /// the session's page opens with `NSWorkspace` instead, and the callback comes back on
  /// the app's own URL scheme through `handle`.
  @MainActor
  public enum BrowserSignIn {
    private static let router = Router()
    private static var waiting: Waiting?

    private struct Waiting {
      let session: ObjectIdentifier
      let callbackScheme: String?
      let completion: ASWebAuthenticationSession.CompletionHandler
      var returned: Task<Void, Never>?
    }

    /// Runs `flow` with its web authentication sessions opened in the default browser.
    static func run<T>(_ flow: () async throws -> T) async throws -> T {
      ArgusBrowserAuthInstall()
      ArgusBrowserAuthSetRouter(router)
      defer {
        ArgusBrowserAuthSetRouter(nil)
        finish(nil, ASWebAuthenticationSessionError(.canceledLogin))
      }
      return try await flow()
    }

    /// The callback, from `onOpenURL`; true when a sign-in was waiting for it.
    @discardableResult
    public static func handle(_ url: URL) -> Bool {
      guard let waiting, let scheme = url.scheme,
        waiting.callbackScheme.map({ $0.caseInsensitiveCompare(scheme) == .orderedSame }) ?? false
      else { return false }
      NSApp.activate()
      finish(url, nil)
      return true
    }

    fileprivate static func start(
      _ session: ObjectIdentifier, url: URL, callbackScheme: String?,
      completion: @escaping ASWebAuthenticationSession.CompletionHandler
    ) -> Bool {
      finish(nil, ASWebAuthenticationSessionError(.canceledLogin))
      guard NSWorkspace.shared.open(url) else { return false }
      waiting = Waiting(
        session: session, callbackScheme: callbackScheme, completion: completion,
        returned: watchForReturn())
      return true
    }

    fileprivate static func cancel(_ session: ObjectIdentifier) {
      guard waiting?.session == session else { return }
      waiting?.returned?.cancel()
      waiting = nil
    }

    /// Coming back to the app without the callback counts as closing the page, after a
    /// moment for a callback that's on its way.
    private static func watchForReturn() -> Task<Void, Never> {
      Task {
        let center = NotificationCenter.default
        if NSApp.isActive {
          for await _ in center.notifications(named: NSApplication.didResignActiveNotification) { break }
        }
        for await _ in center.notifications(named: NSApplication.didBecomeActiveNotification) { break }
        try? await Task.sleep(for: .seconds(1.5))
        guard !Task.isCancelled else { return }
        finish(nil, ASWebAuthenticationSessionError(.canceledLogin))
      }
    }

    private static func finish(_ url: URL?, _ error: Error?) {
      guard let current = waiting else { return }
      waiting = nil
      current.returned?.cancel()
      current.completion(url, error)
    }

    private final class Router: NSObject, ArgusBrowserAuthRouter {
      func startSession(
        _ session: ASWebAuthenticationSession, url: URL, callbackScheme: String?,
        completion: @escaping ASWebAuthenticationSession.CompletionHandler
      ) -> Bool {
        // ClerkKit starts and cancels its session on the main actor.
        nonisolated(unsafe) let completion = completion
        let id = ObjectIdentifier(session)
        return MainActor.assumeIsolated {
          BrowserSignIn.start(id, url: url, callbackScheme: callbackScheme, completion: completion)
        }
      }

      func cancelSession(_ session: ASWebAuthenticationSession) {
        let id = ObjectIdentifier(session)
        MainActor.assumeIsolated { BrowserSignIn.cancel(id) }
      }
    }
  }
#endif
