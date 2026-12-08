import { loadAppSettings } from "../../appSettings/store";

export const DEFAULT_AUTO_PAUSE_IDLE_DAYS = 7;

/** Days without activity before a fully pushed session is paused; 0 never. */
export function autoPauseIdleDays(): number {
  const value = loadAppSettings().auto_pause_idle_days;

  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : DEFAULT_AUTO_PAUSE_IDLE_DAYS;
}
