import {
  MAX_RUNNER_SVG_BYTES,
  type RunnerIcon,
  svgToRunnerIcon,
} from "@argus/remote-protocol";

const ICON_TIMEOUT_MS = 15_000;

/** The agent's `icon.svg`, kept only when it converts to a mark; null on any failure. */
export async function fetchRegistryIcon(
  url: string | null,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  if (!url?.startsWith("https://")) {
    return null;
  }
  try {
    const res = await fetcher(url, {
      signal: AbortSignal.timeout(ICON_TIMEOUT_MS),
    });
    if (!res.ok) {
      return null;
    }
    const svg = await res.text();
    if (svg.length > MAX_RUNNER_SVG_BYTES || !svgToRunnerIcon(svg)) {
      return null;
    }

    return svg;
  } catch {
    return null;
  }
}

const marks = new Map<string, RunnerIcon | null>();
const inFlight = new Map<string, Promise<void>>();
const LIST_BUDGET_MS = 4_000;
const CONCURRENCY = 8;

/** Tests only. */
export function resetRegistryMarks(): void {
  marks.clear();
  inFlight.clear();
}

/** A fetched mark, or null when it isn't (yet) known. */
export function registryMark(url: string | null): RunnerIcon | null {
  return url ? (marks.get(url) ?? null) : null;
}

/**
 * Fetch the marks a listing needs, waiting at most a few seconds; slower ones
 * keep loading and show on the next listing.
 */
export async function loadRegistryMarks(
  urls: (string | null)[],
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const queue = [
    ...new Set(urls.filter((u): u is string => !!u && !marks.has(u))),
  ];
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      let pending = inFlight.get(url);
      if (!pending) {
        const key = url;
        pending = fetchRegistryIcon(key, fetcher).then((svg) => {
          marks.set(key, svg ? svgToRunnerIcon(svg) : null);
          inFlight.delete(key);
        });
        inFlight.set(key, pending);
      }
      await pending;
    }
  };
  await Promise.race([
    Promise.all(Array.from({ length: CONCURRENCY }, worker)),
    new Promise((r) => setTimeout(r, LIST_BUDGET_MS).unref()),
  ]);
}
