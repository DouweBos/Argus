import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({
  downloadCiArtifact: async (_root: string, _id: number, file: string) => {
    fs.writeFileSync(file, "0123456789");
  },
}));

const staging = await import("./actionsStaging");

describe("staged artifacts", () => {
  it("reads a staged zip in chunks, then forgets it", async () => {
    const { token, size } = await staging.stageCiArtifact("/r", 1);
    expect(size).toBe(10);
    const a = staging.readStagedCiArtifact(token, 0, 6);
    const b = staging.readStagedCiArtifact(token, 6, 6);
    expect(Buffer.from(a.data, "base64").toString()).toBe("012345");
    expect(a.eof).toBe(false);
    expect(Buffer.from(b.data, "base64").toString()).toBe("6789");
    expect(b.eof).toBe(true);
    staging.releaseCiArtifact(token);
    expect(() => staging.readStagedCiArtifact(token, 0, 1)).toThrow();
  });
});
