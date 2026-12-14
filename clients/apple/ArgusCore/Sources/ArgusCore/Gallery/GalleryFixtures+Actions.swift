import ArgusKit
import Foundation

/// GitHub Actions for `GalleryGit`'s luma: a dozen runs across workflows and
/// branches, one running, one failed with annotations, one queued, and a long log.
extension GalleryFixtures {
  public enum ActionsRun: Sendable {
    /// CI on the session's branch, its tests still going.
    case running
    /// CI on main, failed in its tests with annotations.
    case failed
  }

  public static let actionsRunningId = 9_120_004_412
  public static let actionsFailedId = 9_119_870_233
  public static let actionsFailedJobId = 25_330_118_007

  public static func actions(_ open: ActionsRun = .running) -> [String: String] {
    let run = open == .running ? actionRuns[0] : actionRuns[2]
    return [
      ArgusProtocol.Methods.ActionsWorkflows.name: GalleryJSON.encode(["workflows": actionWorkflows]),
      ArgusProtocol.Methods.ActionsRuns.name: GalleryJSON.encode(["runs": actionRuns, "total_count": 148]),
      ArgusProtocol.Methods.ActionsRun.name: GalleryJSON.encode(["run": run]),
      ArgusProtocol.Methods.ActionsJobs.name: GalleryJSON.encode(["jobs": open == .running ? runningJobs : failedJobs]),
      ArgusProtocol.Methods.ActionsAnnotations.name: GalleryJSON.encode([
        "annotations": open == .running ? [] : failedAnnotations
      ]),
      ArgusProtocol.Methods.ActionsJobLog.name: GalleryJSON.encode(["log": ["text": actionsLog, "truncated": true]]),
      "\(ArgusProtocol.Methods.ActionsAnnotations.name)?job_id=\(actionsFailedJobId)": GalleryJSON.encode([
        "annotations": failedAnnotations
      ]),
      "\(ArgusProtocol.Methods.ActionsAnnotations.name)?job_id=25330118005": GalleryJSON.encode([
        "annotations": [["level": "notice", "message": "Typecheck reused the pnpm store cache (412 MB)."]]
      ]),
      ArgusProtocol.Methods.ActionsArtifacts.name: GalleryJSON.encode(["artifacts": artifacts]),
      ArgusProtocol.Methods.ActionsArtifactDownload.name: GalleryJSON.encode([
        "file": ["name": "coverage-report.zip", "data": Data("PK gallery".utf8).base64EncodedString(), "size": 10]
      ]),
      ArgusProtocol.Methods.ActionsWorkflowFile.name: GalleryJSON.encode(["text": ciWorkflowFile]),
      "\(ArgusProtocol.Methods.ActionsWorkflowFile.name)?path=.github/workflows/release.yml": GalleryJSON.encode([
        "text": releaseWorkflowFile
      ]),
      ArgusProtocol.Methods.ActionsDispatchForm.name: GalleryJSON.encode([
        "form": ["dispatchable": false, "inputs": [], "unreadable": false]
      ]),
      "\(ArgusProtocol.Methods.ActionsDispatchForm.name)?path=.github/workflows/release.yml": GalleryJSON.encode([
        "form": ["dispatchable": true, "inputs": releaseInputs, "unreadable": false]
      ]),
      "\(ArgusProtocol.Methods.ActionsDispatchForm.name)?path=.github/workflows/e2e.yml": GalleryJSON.encode([
        "form": ["dispatchable": true, "inputs": [], "unreadable": true]
      ]),
    ]
  }

  private static var artifacts: [[String: Any]] {
    let made = iso(Date().addingTimeInterval(-31 * 60))
    return [
      [
        "id": 3_410_221_901, "name": "coverage-report", "sizeInBytes": 2_412_877, "expired": false, "createdAt": made,
        "expiresAt": iso(Date().addingTimeInterval(89 * 86_400)), "digest": "sha256:9f2c41",
      ],
      [
        "id": 3_410_221_902, "name": "playwright-traces", "sizeInBytes": 48_301_554, "expired": false,
        "createdAt": made, "expiresAt": iso(Date().addingTimeInterval(89 * 86_400)), "digest": NSNull(),
      ],
      [
        "id": 3_398_004_117, "name": "web-dist", "sizeInBytes": 9_871_002, "expired": true, "createdAt": made,
        "expiresAt": NSNull(), "digest": NSNull(),
      ],
    ]
  }

  /// One input of every kind a dispatch form can ask for.
  private static var releaseInputs: [[String: Any]] {
    [
      [
        "name": "version", "description": "The version to tag, without the v.", "required": true, "default": "",
        "type": "string", "options": [],
      ],
      [
        "name": "channel", "description": "Where the build goes.", "required": true, "default": "beta",
        "type": "choice", "options": ["alpha", "beta", "stable"],
      ],
      [
        "name": "dry_run", "description": "Build and sign, but publish nothing.", "required": false, "default": "true",
        "type": "boolean", "options": [],
      ],
      [
        "name": "build_number", "description": "Leave empty to use the run number.", "required": false,
        "default": "", "type": "number", "options": [],
      ],
      [
        "name": "environment", "description": "", "required": false, "default": "production",
        "type": "environment", "options": [],
      ],
    ]
  }

  public static let ciWorkflowFile = """
    name: CI

    on:
      push:
        branches: [main]
      pull_request:

    concurrency:
      group: ci-${{ github.ref }}
      cancel-in-progress: true

    jobs:
      typecheck:
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v4
          - uses: pnpm/action-setup@v4
          - run: pnpm install --frozen-lockfile
          - run: pnpm typecheck

      test:
        name: Unit tests (node ${{ matrix.node }})
        runs-on: ubuntu-latest
        strategy:
          matrix:
            node: [24]
        steps:
          - uses: actions/checkout@v4
          - uses: pnpm/action-setup@v4
          - run: pnpm install --frozen-lockfile
          - run: pnpm test
          - uses: actions/upload-artifact@v4
            with:
              name: coverage-report
              path: coverage/

      build:
        name: Build web client
        runs-on: ubuntu-latest
        steps:
          - uses: actions/checkout@v4
          - run: pnpm install --frozen-lockfile
          - run: pnpm build
    """

  private static let releaseWorkflowFile = """
    name: Release

    on:
      workflow_dispatch:
        inputs:
          version:
            description: The version to tag, without the v.
            required: true
          channel:
            type: choice
            options: [alpha, beta, stable]
            default: beta
          dry_run:
            type: boolean
            default: true

    jobs:
      release:
        runs-on: macos-15
        steps:
          - uses: actions/checkout@v4
          - run: pnpm release --channel ${{ inputs.channel }}
    """

  private static let workflowIds = ["CI": 61_022_391, "Release": 61_022_392, "E2E": 64_110_870, "Lint": 61_022_393]

  /// The failed CI run, as a screen that's handed one reads it.
  public static var actionsFailedRun: ArgusProtocol.CiRun {
    let json = GalleryJSON.encode(actionRuns[2])
    return try! ProtocolCodec.decoder.decode(ArgusProtocol.CiRun.self, from: Data(json.utf8))
  }

  public static var actionsWorkflows: [ArgusProtocol.CiWorkflow] {
    let json = GalleryJSON.encode(actionWorkflows)
    return (try? ProtocolCodec.decoder.decode([ArgusProtocol.CiWorkflow].self, from: Data(json.utf8))) ?? []
  }

  private static var actionWorkflows: [[String: Any]] {
    [
      ["id": workflowIds["CI"]!, "name": "CI", "path": ".github/workflows/ci.yml", "enabled": true],
      ["id": workflowIds["Release"]!, "name": "Release", "path": ".github/workflows/release.yml", "enabled": true],
      ["id": workflowIds["E2E"]!, "name": "E2E", "path": ".github/workflows/e2e.yml", "enabled": true],
      ["id": workflowIds["Lint"]!, "name": "Lint", "path": ".github/workflows/lint.yml", "enabled": true],
      ["id": 61_022_394, "name": "Nightly benchmarks", "path": ".github/workflows/bench.yml", "enabled": false],
    ]
  }

  /// Newest first, as GitHub lists them.
  private static var actionRuns: [[String: Any]] {
    let rows: [(Int, String, String, Int, String, String, String, String, Double, Double?)] = [
      // id, workflow, title, number, event, branch, status, actor, minutes ago, minutes it ran
      (actionsRunningId, "CI", "feat(session): pick a merge strategy per project", 1482, "push", GalleryGit.branch,
       "in_progress", "maya-chen", 4, nil),
      (9_120_003_101, "Release", "Release v0.71.0", 211, "workflow_dispatch", "main", "queued", "jonas-weber", 6, nil),
      (actionsFailedId, "CI", "fix(terminal): keep the pty at 80x24 until the first resize", 1481, "push", "main",
       "failure", "priya-nair", 38, 7.4),
      (9_119_860_002, "Lint", "fix(terminal): keep the pty at 80x24 until the first resize", 977, "push", "main",
       "success", "priya-nair", 38, 1.2),
      (9_119_412_550, "E2E", "Pick a merge strategy per project", 302, "pull_request", GalleryGit.branch, "success",
       "maya-chen", 95, 14.6),
      (9_119_301_877, "CI", "Pick a merge strategy per project", 1480, "pull_request", GalleryGit.branch, "cancelled",
       "maya-chen", 102, 2.1),
      (9_118_877_310, "CI", "chore(deps): bump vite to 7.1.4", 1479, "pull_request", "renovate/vite-7.x", "success",
       "renovate[bot]", 180, 6.8),
      (9_118_401_022, "Release", "Release v0.70.2", 210, "workflow_dispatch", "main", "success", "jonas-weber", 420,
       11.3),
      (9_118_220_918, "CI", "feat(remote): show the computer's battery", 1478, "push", "feat/battery", "failure",
       "alex-kim", 610, 5.2),
      (9_117_900_455, "E2E", "feat(remote): show the computer's battery", 301, "push", "feat/battery", "skipped",
       "alex-kim", 610, 0),
      (9_117_512_390, "CI", "docs: explain worktree pools", 1477, "push", "main", "success", "maya-chen", 1_440, 6.1),
      (9_117_001_774, "Lint", "docs: explain worktree pools", 976, "push", "main", "success", "maya-chen", 1_440, 1.0),
    ]
    return rows.map { id, workflow, title, number, event, branch, status, actor, ago, ran in
      let created = Date().addingTimeInterval(-ago * 60)
      let started: Date? = status == "queued" ? nil : created.addingTimeInterval(8)
      let updated = started.map { $0.addingTimeInterval((ran ?? 0) * 60) } ?? created
      return [
        "id": id, "number": number, "attempt": id == actionsFailedId ? 2 : 1, "title": title,
        "workflowId": workflowIds[workflow]!, "workflowName": workflow,
        "workflowPath": ".github/workflows/\(workflow.lowercased()).yml", "event": event, "branch": branch,
        "headSha": String(format: "%08x", id % 0xFFFF_FFFF) + "4c1e9a0b2d7f3e8a", "status": status, "actor": actor,
        "createdAt": iso(created), "updatedAt": iso(updated), "startedAt": started.map(iso) ?? NSNull(),
        "url": "https://github.com/acme/luma/actions/runs/\(id)",
      ]
    }
  }

  private static var runningJobs: [[String: Any]] {
    let start = Date().addingTimeInterval(-4 * 60 + 8)
    return [
      job(25_330_412_001, "Typecheck", "success", start, minutes: 1.6, steps: [
        ("Set up job", "success", 0.05), ("Checkout", "success", 0.1), ("Install pnpm", "success", 0.2),
        ("Install dependencies", "success", 0.7), ("pnpm typecheck", "success", 0.5), ("Complete job", "success", 0.01),
      ]),
      job(25_330_412_002, "Unit tests (node 24)", "in_progress", start, minutes: nil, steps: [
        ("Set up job", "success", 0.05), ("Checkout", "success", 0.1), ("Install dependencies", "success", 0.8),
        ("pnpm test", "in_progress", nil), ("Upload coverage", "queued", nil), ("Complete job", "queued", nil),
      ]),
      job(25_330_412_003, "Build web client", "in_progress", start, minutes: nil, steps: [
        ("Set up job", "success", 0.05), ("Checkout", "success", 0.1), ("Install dependencies", "success", 0.9),
        ("pnpm build", "in_progress", nil), ("Complete job", "queued", nil),
      ]),
      job(25_330_412_004, "Swift tests", "queued", nil, minutes: nil, steps: []),
    ]
  }

  private static var failedJobs: [[String: Any]] {
    let start = Date().addingTimeInterval(-38 * 60 + 8)
    return [
      job(25_330_118_005, "Typecheck", "success", start, minutes: 1.5, steps: [
        ("Set up job", "success", 0.05), ("Checkout", "success", 0.1), ("Install dependencies", "success", 0.7),
        ("pnpm typecheck", "success", 0.6), ("Complete job", "success", 0.01),
      ]),
      job(actionsFailedJobId, "Unit tests (node 24)", "failure", start, minutes: 7.2, steps: [
        ("Set up job", "success", 0.05), ("Checkout", "success", 0.1), ("Install dependencies", "success", 0.8),
        ("pnpm test", "failure", 6.1), ("Upload coverage", "skipped", nil), ("Complete job", "success", 0.02),
      ]),
      job(25_330_118_009, "Build web client", "success", start, minutes: 3.4, steps: [
        ("Set up job", "success", 0.05), ("Checkout", "success", 0.1), ("Install dependencies", "success", 0.9),
        ("pnpm build", "success", 2.2), ("Complete job", "success", 0.01),
      ]),
    ]
  }

  private static var failedAnnotations: [[String: Any]] {
    [
      [
        "level": "failure", "title": "terminal/pty.test.ts › resizes once the first frame arrives",
        "message": "expected 80 to be 120 // Object.is equality", "path": "packages/host/src/services/terminal/pty.test.ts",
        "line": 42,
      ],
      [
        "level": "failure", "title": NSNull(), "message": "Process completed with exit code 1.", "path": NSNull(),
        "line": NSNull(),
      ],
      [
        "level": "warning", "title": NSNull(),
        "message": "Node.js 20 actions are deprecated. Please update actions/upload-artifact to v5.",
        "path": NSNull(), "line": NSNull(),
      ],
    ]
  }

  private static func job(
    _ id: Int, _ name: String, _ status: String, _ start: Date?, minutes: Double?,
    steps: [(String, String, Double?)]
  ) -> [String: Any] {
    var cursor = start ?? Date()
    let stepRows: [[String: Any]] = steps.enumerated().map { index, step in
      let (stepName, stepStatus, ran) = step
      let began: Date? = stepStatus == "queued" || stepStatus == "skipped" || start == nil ? nil : cursor
      let ended = ran.map { cursor.addingTimeInterval($0 * 60) }
      if let ended { cursor = ended }
      return [
        "number": index + 1, "name": stepName, "status": stepStatus, "startedAt": began.map(iso) ?? NSNull(),
        "completedAt": ended.map(iso) ?? NSNull(),
      ]
    }
    return [
      "id": id, "runId": actionsRunningId, "name": name, "status": status,
      "startedAt": start.map(iso) ?? NSNull(),
      "completedAt": minutes.flatMap { m in start.map { iso($0.addingTimeInterval(m * 60)) } } ?? NSNull(),
      "steps": stepRows, "url": "https://github.com/acme/luma/actions/runs/1/job/\(id)",
    ]
  }

  private static func iso(_ date: Date) -> String { date.formatted(.iso8601) }

  /// A failed test job's log as GitHub serves it: a timestamp on every line, groups, an error.
  public static var actionsLog: String {
    let base = Date().addingTimeInterval(-38 * 60)
    var lines = [
      "##[group]Run pnpm test", "pnpm test", "shell: /usr/bin/bash -e {0}", "##[endgroup]",
      "", "> argus@0.71.0 test /home/runner/work/luma/luma", "> vitest run", "",
      " RUN  v3.2.4 /home/runner/work/luma/luma", "",
    ]
    let suites = [
      "session/worktree", "session/merge", "session/setup", "git/run", "git/status", "remote/gateway",
      "remote/noise", "remote/scope", "agent/stream", "agent/runner", "terminal/node-pty", "file/watch",
    ]
    for round in 0..<14 {
      for suite in suites {
        lines.append(" ✓ packages/host/src/services/\(suite).test.ts (\(8 + (round * 7 + suite.count) % 23) tests) \(40 + (round * 13 + suite.count * 3) % 400)ms")
      }
    }
    lines += [
      " ❯ packages/host/src/services/terminal/pty.test.ts (6 tests | 1 failed) 212ms",
      "   × resizes once the first frame arrives 18ms",
      "     → expected 80 to be 120 // Object.is equality", "",
      "⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯", "",
      " FAIL  packages/host/src/services/terminal/pty.test.ts > resizes once the first frame arrives",
      "AssertionError: expected 80 to be 120 // Object.is equality", "",
      "- Expected", "+ Received", "", "- 120", "+ 80", "",
      " ❯ packages/host/src/services/terminal/pty.test.ts:42:28",
      "     40|     pty.write(frame)", "     41|     await settle()",
      "     42|     expect(pty.cols).toBe(120)", "       |                            ^", "     43|   })", "",
      " Test Files  1 failed | 168 passed (169)", "      Tests  1 failed | 2214 passed (2215)",
      "   Duration  6m 4s", "", " ELIFECYCLE  Test failed. See above for more details.",
      "##[error]Process completed with exit code 1.",
    ]
    let stamp = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
    return lines.enumerated().map { index, line in
      "\(stamp.format(base.addingTimeInterval(Double(index) * 0.17))) \(line)"
    }.joined(separator: "\n")
  }
}
