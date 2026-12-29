/**
 * `{{ path | filter:arg }}` templates over a data source's JSON. A string
 * that is one binding keeps the value's type (a number, an array); anything
 * else is text.
 */

const BINDING = /\{\{\s*([^}]*?)\s*\}\}/g;
const WHOLE = /^\{\{\s*([^}]*?)\s*\}\}$/;

export type Scope = Record<string, unknown>;

function segments(path: string): string[] {
  return path
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .map((s) => s.trim())
    .filter(Boolean);
}

function lookup(scope: Scope, path: string): unknown {
  let value: unknown = scope;
  for (const key of segments(path)) {
    if (value === null || value === undefined) {
      return undefined;
    }
    if (
      key === "length" &&
      (Array.isArray(value) || typeof value === "string")
    ) {
      value = value.length;
      continue;
    }
    value = (value as Record<string, unknown>)[key];
  }

  return value;
}

/** A literal in a binding: a quoted string or a number. */
function literal(expr: string): { value: unknown } | null {
  const quoted = /^(["'])(.*)\1$/.exec(expr);
  if (quoted) {
    return { value: quoted[2] };
  }
  if (/^-?\d+(\.\d+)?$/.test(expr)) {
    return { value: Number(expr) };
  }

  return null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value.replace(/[,$%]/g, ""));

    return Number.isFinite(n) ? n : null;
  }
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  return null;
}

/** Epoch ms from a date string, epoch seconds or ms. */
export function asDate(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const ms = Date.parse(value);

    return Number.isNaN(ms) ? null : ms;
  }

  return null;
}

function trimNumber(n: number, digits = 2): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(digits)));
}

function ago(ms: number, now: number): string {
  const minutes = Math.round((now - ms) / 60_000);
  if (minutes < 1) {
    return "now";
  }
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 48) {
    return `${hours}h ago`;
  }

  return `${Math.round(hours / 24)}d ago`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function field(item: unknown, name: string | undefined): unknown {
  return name ? lookup({ item }, `item.${name}`) : item;
}

function applyFilter(
  value: unknown,
  name: string,
  arg: string | undefined,
  now: number,
): unknown {
  const list = Array.isArray(value) ? value : null;
  switch (name) {
    case "count":
      return list?.length ?? (value == null ? 0 : 1);
    case "first":
      return list?.[0];
    case "last":
      return list?.[list.length - 1];
    case "sum":
      return (list ?? []).reduce<number>(
        (total, item) => total + (asNumber(field(item, arg)) ?? 0),
        0,
      );
    case "where": {
      const [key, expected] = (arg ?? "").split("=");

      return (list ?? []).filter((item) => {
        const got = field(item, key);

        return expected === undefined
          ? Boolean(got)
          : String(got).toLowerCase() === expected.toLowerCase();
      });
    }
    case "map":
      return (list ?? []).map((item) => field(item, arg));
    case "join":
      return (list ?? []).map((v) => display(v)).join(arg ?? ", ");
    case "round": {
      const n = asNumber(value);

      return n === null ? value : Math.round(n);
    }
    case "fixed": {
      const n = asNumber(value);

      return n === null ? value : n.toFixed(Number(arg ?? 0));
    }
    case "percent": {
      const n = asNumber(value);

      return n === null ? value : `${trimNumber(n * 100, 1)}%`;
    }
    case "money": {
      const n = asNumber(value);

      return n === null
        ? value
        : `$${n.toLocaleString("en-US", { maximumFractionDigits: Number(arg ?? 0) })}`;
    }
    case "upper":
      return display(value).toUpperCase();
    case "lower":
      return display(value).toLowerCase();
    case "default":
      return value === undefined || value === null || value === ""
        ? (arg ?? "")
        : value;
    case "ago": {
      const ms = asDate(value);

      return ms === null ? value : ago(ms, now);
    }
    case "days": {
      const ms = asDate(value);

      return ms === null ? value : Math.ceil((ms - now) / 86_400_000);
    }
    case "date": {
      const ms = asDate(value);
      if (ms === null) {
        return value;
      }
      const d = new Date(ms);

      return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
    }
    default:
      throw `Unknown filter "${name}" in a binding.`;
  }
}

function evaluate(expr: string, scope: Scope, now: number): unknown {
  const [head, ...filters] = expr.split("|").map((s) => s.trim());
  let value = literal(head)?.value ?? lookup(scope, head);
  for (const filter of filters) {
    const colon = filter.indexOf(":");
    const name = colon < 0 ? filter : filter.slice(0, colon).trim();
    const arg = colon < 0 ? undefined : filter.slice(colon + 1).trim();
    value = applyFilter(value, name, arg?.replace(/^(["'])(.*)\1$/, "$2"), now);
  }

  return value;
}

/** A value as a widget shows it. */
export function display(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number") {
    return trimNumber(value);
  }
  if (Array.isArray(value)) {
    return String(value.length);
  }
  if (typeof value === "object") {
    return "";
  }

  return String(value);
}

/** The template's value: typed when it is one binding, text otherwise. */
export function resolveValue(
  template: string,
  scope: Scope,
  now = Date.now(),
): unknown {
  const whole = WHOLE.exec(template);
  if (whole) {
    return evaluate(whole[1], scope, now);
  }

  return resolveText(template, scope, now);
}

export function resolveText(
  template: string,
  scope: Scope,
  now = Date.now(),
): string {
  return template.replace(BINDING, (_, expr: string) =>
    display(evaluate(expr, scope, now)),
  );
}
