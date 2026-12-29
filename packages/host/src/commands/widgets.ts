import { defineTypedCommand } from "../services/command/registry";
import {
  deleteWidgetFromApp,
  listWidgets,
  refreshWidget,
} from "../services/widgets/manager";
import { listTemplates } from "../services/widgets/templates";

export function registerWidgetCommands(): void {
  defineTypedCommand("widgets_list", () => listWidgets());
  defineTypedCommand("widget_templates", () => listTemplates());
  defineTypedCommand("widget_refresh", (p) => refreshWidget(p.id, "manual"));
  defineTypedCommand("widget_delete", (p) => deleteWidgetFromApp(p.id));
}
