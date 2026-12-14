import { describe, expect, it } from "vitest";
import { parseDispatchForm } from "./workflowDispatch";

describe("parseDispatchForm", () => {
  it("reads typed inputs", () => {
    const form = parseDispatchForm(`
name: Deploy
on:
  push:
  workflow_dispatch:
    inputs:
      env:
        description: Where to
        required: true
        type: choice
        options: [staging, production]
        default: staging
      dry_run:
        type: boolean
        default: false
      note:
        default: ~
`);
    expect(form.dispatchable).toBe(true);
    expect(form.inputs).toEqual([
      {
        name: "env",
        description: "Where to",
        required: true,
        default: "staging",
        type: "choice",
        options: ["staging", "production"],
      },
      {
        name: "dry_run",
        description: "",
        required: false,
        default: "false",
        type: "boolean",
        options: [],
      },
      {
        name: "note",
        description: "",
        required: false,
        default: "",
        type: "string",
        options: [],
      },
    ]);
  });

  it("knows the short trigger forms", () => {
    expect(parseDispatchForm("on: workflow_dispatch").dispatchable).toBe(true);
    expect(
      parseDispatchForm("on: [push, workflow_dispatch]").dispatchable,
    ).toBe(true);
    expect(parseDispatchForm("on:\n  workflow_dispatch:\n").inputs).toEqual([]);
    expect(parseDispatchForm("on: push").dispatchable).toBe(false);
  });

  it("flags a file it can't parse", () => {
    expect(parseDispatchForm("on: [push\n  bad: :").unreadable).toBe(true);
  });
});
