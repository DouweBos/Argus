import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addHostEventSink,
  argusHomeDir,
  createLogger,
  emitHostEvent,
  resetHostEventSinks,
  setErrorSink,
} from "./index";

describe("host-kit", () => {
  afterEach(() => {
    resetHostEventSinks();
    setErrorSink(null);
    vi.unstubAllEnvs();
  });

  it("fans events out to every sink, even after one throws", () => {
    const seen: unknown[] = [];
    addHostEventSink(() => {
      throw new Error("bad sink");
    });
    const off = addHostEventSink((channel, args) => seen.push([channel, args]));
    emitHostEvent("ping", 1, 2);
    off();
    emitHostEvent("ignored");
    expect(seen).toEqual([["ping", [1, 2]]]);
  });

  it("forwards errors to the error sink with their scope", () => {
    const sink = vi.fn();
    setErrorSink(sink);
    vi.spyOn(console, "error").mockImplementation(() => {});
    createLogger("kit").child("sub").error("boom");
    expect(sink).toHaveBeenCalledWith("kit:sub", ["boom"]);
  });

  it("honours ARGUS_HOME", () => {
    vi.stubEnv("ARGUS_HOME", " /tmp/argus-kit ");
    expect(argusHomeDir()).toBe("/tmp/argus-kit");
  });
});
