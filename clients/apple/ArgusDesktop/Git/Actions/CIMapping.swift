import ArgusCore
import ArgusKit
import Foundation
import GroveKit

/// The host's CI wire models as GroveKit's.
nonisolated enum CIMapping {
  static func status(_ status: ArgusProtocol.CiStatus) -> CIRunStatus {
    switch status {
    case .queued: .queued
    case .inProgress: .inProgress
    case .success: .success
    case .failure: .failure
    case .cancelled: .cancelled
    case .skipped: .skipped
    default: .neutral
    }
  }

  static func status(_ status: CIRunStatus) -> ArgusProtocol.CiStatus {
    switch status {
    case .queued: .queued
    case .inProgress: .inProgress
    case .success: .success
    case .failure: .failure
    case .cancelled: .cancelled
    case .skipped: .skipped
    case .neutral: .neutral
    }
  }

  static func query(_ query: CIRunQuery) -> ArgusProtocol.CiRunQuery {
    ArgusProtocol.CiRunQuery(
      workflowId: query.workflowID, branch: query.branch, status: query.status.map(status),
      limit: min(max(query.limit, 1), 100), page: max(query.page, 1))
  }

  static func workflow(_ workflow: ArgusProtocol.CiWorkflow) -> CIWorkflow {
    CIWorkflow(id: Int(workflow.id), name: workflow.name, path: workflow.path, isEnabled: workflow.enabled)
  }

  static func run(_ run: ArgusProtocol.CiRun) -> CIRun {
    let created = date(run.createdAt)
    return CIRun(
      id: Int(run.id), number: Int(run.number), attempt: Int(run.attempt), title: run.title,
      workflowID: Int(run.workflowId), workflowName: run.workflowName, event: run.event, branch: run.branch,
      headSHA: run.headSha, status: status(run.status), actor: run.actor, createdDate: created,
      updatedDate: CiDates.parse(run.updatedAt) ?? created, startedDate: CiDates.parse(run.startedAt),
      webURL: run.url, workflowPath: run.workflowPath)
  }

  static func job(_ job: ArgusProtocol.CiJob) -> CIJob {
    CIJob(
      id: Int(job.id), runID: Int(job.runId), name: job.name, status: status(job.status),
      startedDate: CiDates.parse(job.startedAt), completedDate: CiDates.parse(job.completedAt),
      steps: job.steps.map(step), webURL: job.url)
  }

  static func step(_ step: ArgusProtocol.CiStep) -> CIStep {
    CIStep(
      number: Int(step.number), name: step.name, status: status(step.status),
      startedDate: CiDates.parse(step.startedAt), completedDate: CiDates.parse(step.completedAt))
  }

  static func annotation(_ annotation: ArgusProtocol.CiAnnotation, jobID: Int, index: Int) -> CIAnnotation {
    let level: CIAnnotation.Level =
      switch annotation.level {
      case .failure: .failure
      case .warning: .warning
      default: .notice
      }
    return CIAnnotation(
      jobID: jobID, index: index, level: level, title: annotation.title, message: annotation.message,
      path: annotation.path, line: annotation.line.map { Int($0) })
  }

  static func artifact(_ artifact: ArgusProtocol.CiArtifact) -> CIArtifact {
    CIArtifact(
      id: Int(artifact.id), name: artifact.name, sizeInBytes: Int(artifact.sizeInBytes), isExpired: artifact.expired,
      createdDate: date(artifact.createdAt), expiresDate: CiDates.parse(artifact.expiresAt), digest: artifact.digest)
  }

  /// A required date the host always sends; the epoch if it ever didn't parse.
  private static func date(_ iso: String) -> Date {
    CiDates.parse(iso) ?? Date(timeIntervalSince1970: 0)
  }
}
