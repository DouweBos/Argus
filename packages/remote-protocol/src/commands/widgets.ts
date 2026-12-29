import { z } from "zod";
import { CustomWidget, WidgetTemplate } from "../models/widgets";
import { type CommandSpec, NoParams, Void } from "./spec";

const ById = z.object({ id: z.string() });

/** Custom widgets belong to this machine; the Assistant writes them. */
export const WIDGET_COMMANDS = {
  widgets_list: {
    tier: "admin",
    params: NoParams,
    result: z.array(CustomWidget),
  },
  widget_templates: {
    tier: "admin",
    params: NoParams,
    result: z.array(WidgetTemplate),
  },
  /** Runs its data source now; resolves with how it went. */
  widget_refresh: { tier: "admin", params: ById, result: CustomWidget },
  widget_delete: { tier: "admin", params: ById, result: Void },
} as const satisfies Record<string, CommandSpec>;
