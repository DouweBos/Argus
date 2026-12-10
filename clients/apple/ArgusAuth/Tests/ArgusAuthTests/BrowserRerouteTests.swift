#if os(macOS)
  import ArgusAuthBrowser
  import AuthenticationServices
  import Testing

  @MainActor
  @Suite(.serialized)
  struct BrowserRerouteTests {
    final class Recorder: NSObject, ArgusBrowserAuthRouter {
      var started: (URL, String?)?
      var completion: ASWebAuthenticationSession.CompletionHandler?
      var cancelled = false

      func startSession(
        _: ASWebAuthenticationSession, url: URL, callbackScheme: String?,
        completion: @escaping ASWebAuthenticationSession.CompletionHandler
      ) -> Bool {
        started = (url, callbackScheme)
        self.completion = completion
        return true
      }

      func cancelSession(_: ASWebAuthenticationSession) { cancelled = true }
    }

    @Test func routesStartAndCancelWhileARouterIsSet() {
      ArgusBrowserAuthInstall()
      let recorder = Recorder()
      ArgusBrowserAuthSetRouter(recorder)
      defer { ArgusBrowserAuthSetRouter(nil) }
      var returned: URL?
      let session = ASWebAuthenticationSession(
        url: URL(string: "https://example.com/oauth")!, callbackURLScheme: "dev.example.app"
      ) { url, _ in returned = url }

      #expect(session.start())
      #expect(recorder.started?.0.absoluteString == "https://example.com/oauth")
      #expect(recorder.started?.1 == "dev.example.app")

      recorder.completion?(URL(string: "dev.example.app://callback?rotating_token_nonce=n"), nil)
      #expect(returned?.query == "rotating_token_nonce=n")

      session.cancel()
      #expect(recorder.cancelled)
    }
  }
#endif
