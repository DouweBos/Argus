/** Saves text as a file through the browser's download, the web's stand-in for a save panel. */
export function downloadText(fileName: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Revoked on the next tick: some browsers start the download after click returns.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function chatExportMimeType(format: "json" | "markdown"): string {
  return format === "json"
    ? "application/json;charset=utf-8"
    : "text/markdown;charset=utf-8";
}
