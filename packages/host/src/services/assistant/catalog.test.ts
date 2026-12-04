import { describe, expect, it } from "vitest";
import { describeType, SCOPE_SCHEMAS, settingsCatalog } from "./catalog";

describe("settings catalog", () => {
  it("describes every field, so no setting is invisible to the assistant", () => {
    for (const [scope, schema] of Object.entries(SCOPE_SCHEMAS)) {
      for (const [key, field] of Object.entries(schema.shape)) {
        expect(
          (field as { description?: string }).description,
          `${scope}.${key}`,
        ).toBeTruthy();
      }
    }
  });

  it("leaves out secrets and read-only leftovers", () => {
    const keys = settingsCatalog().map((e) => `${e.scope}.${e.key}`);
    expect(keys).toContain("app.theme");
    expect(keys).toContain("user_project.branch_prefix");
    expect(keys).toContain("project.browser_url");
    expect(keys).not.toContain("app.remote_tunnel_token");
    expect(keys).not.toContain("app.mcp_servers");
  });

  it("names types the way the prompt reads them", () => {
    const shape = SCOPE_SCHEMAS.app.shape;
    expect(describeType(shape.theme)).toBe('one of "dark", "light", "system"');
    expect(describeType(shape.usage_warning_percent)).toBe("integer 0–100");
    expect(describeType(shape.notify_finished)).toBe("boolean");
    expect(describeType(shape.automation_allowed_commands)).toBe(
      "list of string",
    );
  });
});
