import ArgusCore
import ArgusUI
import AuthenticationServices
import SwiftUI

/// Signed out: Sign in with Apple, GitHub, or an emailed code.
struct AccountSignInSection: View {
  @Environment(AccountStore.self) private var account
  @Environment(\.colorScheme) private var colorScheme
  @State private var email = ""
  @State private var code = ""

  var body: some View {
    SettingsGroup(
      AccountSignInCopy.title(account.signInNeeded),
      footer: AccountSignInCopy.detail(account.signInNeeded, deviceNoun: "Mac")
        ?? "Your hosts show up in Settings → Hosts with their current addresses, and this Mac's host joins your account, so your phone reaches it without a pairing code."
    ) {
      if Self.canSignInWithApple {
        // The system button doesn't dim itself when disabled.
        appleButton.disabled(busy).opacity(busy ? 0.4 : 1)
      } else {
        Button {
          Task { await account.signIn(with: .apple) }
        } label: {
          Label {
            Text("Sign in with Apple")
          } icon: {
            busyIcon(.apple) { Image(systemName: "apple.logo") }
          }
          .frame(width: 216)
        }
        .buttonStyle(.secondary)
        .disabled(busy)
      }
      Button {
        Task { await account.signIn(with: .github) }
      } label: {
        Label {
          Text("Sign in with GitHub")
        } icon: {
          busyIcon(.github) { BrandIcon.github.resizable().scaledToFit().frame(width: 13, height: 13) }
        }
        .frame(width: 216)
      }
      .buttonStyle(.secondary)
      .disabled(busy)

      if account.isWaitingOnBrowser {
        HStack {
          Text("Finish signing in in your browser.")
            .foregroundStyle(.secondary)
          Spacer()
          Button("Cancel") {
            if let provider = account.signingInWith {
              MacTelemetry.capture(.accountSignInCancelled(provider: provider))
            }
            account.cancelBrowserSignIn()
          }
            .buttonStyle(.secondary)
        }
      }

      if account.awaitingEmailCode {
        HStack {
          TextField("Code from the email", text: $code)
            .textFieldStyle(.roundedBorder)
            .onSubmit(verify)
          Button(action: verify) {
            if account.signingInWith == .email {
              ProgressView().controlSize(.small)
            } else {
              Text("Verify")
            }
          }
          .buttonStyle(.accent)
          .disabled(code.trimmingCharacters(in: .whitespaces).isEmpty)
          Button("Use Another Email") {
            code = ""
            account.cancelEmailCode()
          }
          .buttonStyle(.secondary)
        }
        .disabled(busy)
      } else {
        HStack {
          TextField("you@example.com", text: $email)
            .textFieldStyle(.roundedBorder)
            .onSubmit(send)
          Button("Email Me a Code", action: send)
            .buttonStyle(.accent)
            .disabled(!email.contains("@"))
        }
        .disabled(busy)
      }
      SettingsError(text: account.error)
      if account.signInNeeded != nil, account.phase == .ready {
        HStack {
          Spacer()
          Button("Cancel") { account.cancelSignInNeeded() }
            .buttonStyle(.secondary)
        }
      }
    }
    .task { await account.prepare() }
  }

  /// Everything but the browser sign-in's Cancel waits while a sign-in runs.
  private var busy: Bool { account.phase == .signingIn }

  /// A spinner in place of the provider's mark while its sign-in runs.
  @ViewBuilder private func busyIcon(
    _ provider: AccountSignInProvider, @ViewBuilder mark: () -> some View
  ) -> some View {
    if account.signingInWith == provider {
      ProgressView().controlSize(.mini)
    } else {
      mark()
    }
  }

  private var appleButton: some View {
    SignInWithAppleButton(.signIn) { request in
      request.requestedScopes = [.email]
    } onCompletion: { result in
      guard case .success(let authorization) = result,
        let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
        let token = credential.identityToken.flatMap({ String(data: $0, encoding: .utf8) })
      else { return }
      Task { await account.signInWithApple(idToken: token) }
    }
    .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
    .frame(width: 240, height: 32)
    .clickable()
  }

  /// Development-signed builds carry the Sign in with Apple entitlement. Developer ID
  /// builds can't (Apple doesn't support it there), so they sign in with Apple on the web.
  static let canSignInWithApple: Bool = {
    guard let task = SecTaskCreateFromSelf(nil) else { return false }
    return SecTaskCopyValueForEntitlement(task, "com.apple.developer.applesignin" as CFString, nil) != nil
  }()

  private func send() {
    guard email.contains("@") else { return }
    Task { await account.sendEmailCode(email) }
  }

  private func verify() {
    Task { await account.verifyEmailCode(code) }
  }
}
