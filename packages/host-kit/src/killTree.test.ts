import { spawn } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { killTree } from "./killTree";

vi.mock("node:child_process", () => ({
  spawn: vi.fn(() => ({ on: vi.fn(), unref: vi.fn() })),
}));

describe("killTree", () => {
  afterEach(() => vi.restoreAllMocks());

  it("signals the process group on POSIX", () => {
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    killTree(42, "SIGTERM", "darwin");
    expect(kill).toHaveBeenCalledWith(-42, "SIGTERM");
    expect(spawn).not.toHaveBeenCalled();
  });

  it("throws like process.kill when the group is gone", () => {
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw Object.assign(new Error("ESRCH"), { code: "ESRCH" });
    });
    expect(() => killTree(42, "SIGKILL", "linux")).toThrow("ESRCH");
  });

  it("ends the tree with taskkill on Windows", () => {
    const kill = vi.spyOn(process, "kill");
    killTree(42, "SIGTERM", "win32");
    expect(spawn).toHaveBeenCalledWith(
      "taskkill",
      ["/T", "/F", "/PID", "42"],
      expect.objectContaining({ windowsHide: true }),
    );
    expect(kill).not.toHaveBeenCalled();
  });
});
