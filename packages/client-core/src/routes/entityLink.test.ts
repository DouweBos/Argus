import { describe, expect, it } from "vitest";
import { parseEntityLink } from "./entityLink";

describe("parseEntityLink", () => {
  it.each([
    ["argus://sessions/s1/agents/a1", "agent"],
    ["argus://sessions/s1/agents", "session"],
    ["argus://sessions/s1/git/history", "session"],
    ["argus://automations/a1", "automation"],
    ["argus://automations/a1/trigger", "automation"],
    ["argus://automations/a1/runs/r1", "run"],
    ["argus://automations/quick/runs/r1", "run"],
    ["argus://teammates/t1", "teammate"],
    ["argus://assistant", "assistant"],
    ["argus://pull-requests/acme/web/12", "pullRequest"],
    ["argus://issues/ENG-42", "issue"],
    ["argus://inbox/proposals/p1", "proposal"],
    ["argus://inbox", "inbox"],
    ["argus://blueprints/b1", "blueprint"],
    ["argus://devices/ios/ABC", "device"],
    ["argus://usage/cost", "usage"],
    ["argus://settings/keyboard", "settings"],
    ["argus://notifications", "screen"],
  ])("%s is a %s", (url, kind) => {
    expect(parseEntityLink(url)?.kind).toBe(kind);
  });

  it("keeps the path and query", () => {
    expect(parseEntityLink("argus://automations/a1/runs/r1?host=mini")).toEqual(
      { path: "/automations/a1/runs/r1?host=mini", kind: "run" },
    );
  });

  it.each([
    "https://argus.houwert.dev/automations",
    "argus-file:///tmp/a.swift",
    "argus://nowhere/at/all",
  ])("ignores %s", (url) => {
    expect(parseEntityLink(url)).toBeNull();
  });
});
