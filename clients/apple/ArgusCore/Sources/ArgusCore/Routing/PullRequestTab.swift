/// A pull request screen's tab a route can name: `?tab=` on `/pull-requests/:owner/:repo/:number`.
/// The Overview has none; the Guide has a route of its own.
public enum PullRequestTab: String, Hashable, Sendable, CaseIterable {
  case checks, commits, files
}
