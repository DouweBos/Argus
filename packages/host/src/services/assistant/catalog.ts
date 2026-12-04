/**
 * Every setting the assistant may read or change, walked from the wire
 * schemas so a new setting reaches it with no edit here.
 */

import {
  AppSettings as AppSettingsSchema,
  ArgusConfig as ArgusConfigSchema,
  UserProjectSettings as UserProjectSettingsSchema,
} from "@argus/remote-protocol";
import type { z } from "zod";

export type SettingScope = "app" | "mac" | "project" | "user_project";

export interface SettingEntry {
  scope: SettingScope;
  key: string;
  /** `boolean`, `integer 0–100`, `one of …`, `list of string`, `object`. */
  type: string;
  description: string;
}

/** Shapes the schemas declare per scope; `mac` comes from the app itself. */
export const SCOPE_SCHEMAS = {
  app: AppSettingsSchema,
  project: ArgusConfigSchema,
  user_project: UserProjectSettingsSchema,
} as const;

/** Read-only leftovers, secrets and bookkeeping the assistant never touches. */
export const HIDDEN_KEYS: Record<keyof typeof SCOPE_SCHEMAS, Set<string>> = {
  app: new Set([
    "mcp_servers",
    "remote_cloudflare_enabled",
    "remote_provider",
    "remote_public_url",
    "remote_tailscale_enabled",
    "remote_tunnel_mode",
    "remote_tunnel_token",
  ]),
  project: new Set(),
  user_project: new Set(["previous_worktrees_roots"]),
};

interface ZodInternals {
  _zod: {
    def: {
      type: string;
      innerType?: z.ZodType;
      element?: z.ZodType;
      entries?: Record<string, string>;
      options?: z.ZodType[];
    };
  };
  format?: string | null;
  minValue?: number | null;
  maxValue?: number | null;
}

/** A field's type as the prompt reads it. */
export function describeType(schema: z.ZodType): string {
  const s = schema as unknown as ZodInternals;
  const def = s._zod.def;
  switch (def.type) {
    case "optional":
    case "nullable":
    case "default":
      return describeType(def.innerType as z.ZodType);
    case "enum":
      return `one of ${Object.values(def.entries ?? {})
        .map((v) => JSON.stringify(v))
        .join(", ")}`;
    case "array":
      return `list of ${describeType(def.element as z.ZodType)}`;
    case "number": {
      const base = s.format === "safeint" ? "integer" : "number";
      const min = finite(s.minValue);
      const max = finite(s.maxValue);

      if (min !== null && max !== null) {
        return `${base} ${min}–${max}`;
      }

      return min !== null ? `${base} ≥ ${min}` : base;
    }
    case "union":
      return (def.options ?? []).map(describeType).join(" or ");
    case "lazy":
    case "record":
      return "object";
    default:
      return def.type;
  }
}

function finite(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function entriesOf(scope: keyof typeof SCOPE_SCHEMAS): SettingEntry[] {
  return Object.entries(SCOPE_SCHEMAS[scope].shape)
    .filter(([key]) => !HIDDEN_KEYS[scope].has(key))
    .map(([key, field]) => ({
      scope,
      key,
      type: describeType(field as z.ZodType),
      description: (field as z.ZodType).description ?? "",
    }));
}

/** App, project and per-project settings; the Mac app adds its own. */
export function settingsCatalog(): SettingEntry[] {
  return [
    ...entriesOf("app"),
    ...entriesOf("project"),
    ...entriesOf("user_project"),
  ];
}

/** Whether `key` is one the assistant may write in `scope`. */
export function isWritableKey(
  scope: keyof typeof SCOPE_SCHEMAS,
  key: string,
): boolean {
  return key in SCOPE_SCHEMAS[scope].shape && !HIDDEN_KEYS[scope].has(key);
}
