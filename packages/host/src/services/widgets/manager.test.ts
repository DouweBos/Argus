import type { WidgetDefinition } from "@argus/remote-protocol";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

const manager = await import("./manager");
const { runCommand } = await import("./sources");

let home: string;
let previousHome: string | undefined;

function definition(
  overrides: Partial<WidgetDefinition> = {},
): WidgetDefinition {
  return {
    title: "PRs",
    accent: "blue",
    sizes: ["small"],
    layout: { type: "metric", value: "{{ prs | count }}", label: "to review" },
    link: null,
    source: { kind: "none", data: { prs: [1, 2, 3] } },
    refresh_minutes: 15,
    ...overrides,
  };
}

const command = (cmd: string) =>
  ({ kind: "command", command: cmd, repo_root: home, approved: true }) as const;

describe("widgets", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-widgets-"));
    process.env.ARGUS_HOME = home;
    manager.resetWidgets();
  });

  afterEach(() => {
    manager.resetWidgets();
    process.env.ARGUS_HOME = previousHome;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("renders fixed data and keeps it on disk", async () => {
    const widget = manager.createWidget(definition());
    const refreshed = await manager.refreshWidget(widget.id);

    expect(refreshed.status).toBe("ok");
    expect(refreshed.view?.value).toBe("3");
    expect(refreshed.source_label).toBe("Static");
    manager.resetWidgets();
    expect(manager.getWidget(widget.id)?.view?.value).toBe("3");
  });

  it("starts a command unapproved and never runs it", async () => {
    const widget = manager.createWidget(
      definition({ source: command("echo '{\"prs\":[1]}'") }),
    );

    expect(widget.status).toBe("needs_approval");
    expect(widget.source).toMatchObject({ approved: false });
    await expect(manager.refreshWidget(widget.id)).rejects.toMatch(/approval/);
  });

  it("asks again when the command changes, not when the title does", async () => {
    const widget = manager.createWidget(
      definition({ source: command("echo '{\"prs\":[1]}'") }),
    );
    manager.approveWidgetCommand(widget.id);

    const retitled = manager.updateWidget(widget.id, { title: "Mine" });
    expect(retitled.source).toMatchObject({ approved: true });

    const changed = manager.updateWidget(widget.id, {
      source: command("echo '{\"prs\":[1,2]}'"),
    });
    expect(changed.source).toMatchObject({ approved: false });
    expect(changed.status).toBe("needs_approval");
  });

  it("runs an approved command and keeps the last values when it fails", async () => {
    const widget = manager.createWidget(
      definition({ source: command("echo '{\"prs\":[1,2]}'") }),
    );
    manager.approveWidgetCommand(widget.id);
    expect((await manager.refreshWidget(widget.id)).view?.value).toBe("2");

    manager.updateWidget(widget.id, { source: command("echo not json") });
    manager.approveWidgetCommand(widget.id);
    const failed = await manager.refreshWidget(widget.id);

    expect(failed.status).toBe("failed");
    expect(failed.error).toMatch(/JSON/);
    expect(failed.view?.value).toBe("2");
  });

  it("fails a command that runs too long", async () => {
    await expect(runCommand("sleep 5", home, 200)).rejects.toMatchObject({
      reason: "timeout",
    });
  });

  it("names the source the way a row shows it", () => {
    expect(manager.sourceLabel(command("gh pr list --json title"))).toBe(
      "GitHub",
    );
    expect(manager.sourceLabel(command("./on-call.sh"))).toBe("Script");
    expect(
      manager.sourceLabel({
        kind: "mcp",
        server: "posthog",
        tool: "q",
        arguments: {},
        repo_root: null,
      }),
    ).toBe("PostHog");
  });

  it("rejects a command without a project", () => {
    expect(() =>
      manager.createWidget(
        definition({
          source: {
            kind: "command",
            command: "ls",
            repo_root: "rel",
            approved: false,
          },
        }),
      ),
    ).toThrow();
  });
});
