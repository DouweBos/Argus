/**
 * Usage events from code outside the host. The host routes them into its
 * typed catalog (`EventMap`); with no sink set they go nowhere.
 */
export type TelemetrySink = (
  event: string,
  props?: Record<string, unknown>,
) => void;

let sink: TelemetrySink | null = null;

export function setTelemetrySink(next: TelemetrySink | null): void {
  sink = next;
}

export function capture(event: string, props?: Record<string, unknown>): void {
  sink?.(event, props);
}
