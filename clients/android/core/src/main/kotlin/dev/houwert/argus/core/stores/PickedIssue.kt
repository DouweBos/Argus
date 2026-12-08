package dev.houwert.argus.core.stores

import dev.houwert.argus.kit.protocol.generated.GithubIssue
import dev.houwert.argus.kit.protocol.generated.LinearIssue

/** An issue picked to start an agent from: a Linear one, or one in the project's GitHub repository. */
sealed interface PickedIssue {
  val id: String
  /** `ENG-123` or `#42`. */
  val identifier: String
  val title: String
  /** The identifier, then the Linear status or the GitHub labels. */
  val subtitle: String

  data class Linear(val issue: LinearIssue) : PickedIssue {
    override val id get() = "linear:${issue.id}"
    override val identifier get() = issue.identifier
    override val title get() = issue.title
    override val subtitle get() = "${issue.identifier} · ${issue.state.name}"
  }

  data class Github(val issue: GithubIssue) : PickedIssue {
    override val id get() = "github:${issue.url}"
    override val identifier get() = "#${issue.number}"
    override val title get() = issue.title
    override val subtitle get() = (listOf(identifier) + issue.labels.take(3)).joinToString(" · ")
  }
}

/** Where the issue picker looks. */
enum class IssueSource(val label: String) { Linear("Linear"), Github("GitHub") }
