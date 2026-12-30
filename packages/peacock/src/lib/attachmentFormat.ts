/** How an attachment chip words a file: its size, a video's length, a long name. */

/** "500 bytes", "12 KB", "3.4 MB": decimal units, like the native apps' file sizes. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1000) {
    return bytes === 1 ? "1 byte" : `${Math.max(0, Math.round(bytes))} bytes`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  // KB stays whole; bigger units keep one decimal below 100.
  const shown =
    unit === 0 || value >= 100 ? Math.round(value).toString() : trimZero(value);

  return `${shown} ${units[unit]}`;
}

function trimZero(value: number): string {
  const fixed = value.toFixed(1);

  return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed;
}

/** "0:07", "1:23", "1:02:03". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s.toString().padStart(2, "0");

  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Shortens a name in the middle, keeping its start and its extension readable. */
export function middleTruncate(name: string, max = 24): string {
  if (name.length <= max) {
    return name;
  }
  const keep = max - 1;
  const tail = Math.ceil(keep / 2);

  return `${name.slice(0, keep - tail)}…${name.slice(name.length - tail)}`;
}

/** The extension a file chip shows in its badge, upper-cased; null without one. */
export function fileExtensionLabel(name: string): string | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) {
    return null;
  }
  const ext = name.slice(dot + 1);

  return ext.length > 4 ? null : ext.toUpperCase();
}
