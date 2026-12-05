/**
 * A `.cmd` next to a node-script shim: Windows runs neither shebangs nor
 * extensionless files from PATH.
 */

/** Batch text for a literal: `%` would expand. */
const batchLiteral = (s: string): string => s.replaceAll("%", "%%");

export function cmdShimSource(
  node: string,
  script: string,
  defaults: Record<string, string> = {},
): string {
  return [
    "@echo off",
    "setlocal",
    ...Object.entries(defaults).map(
      ([k, v]) => `if not defined ${k} set "${k}=${batchLiteral(v)}"`,
    ),
    `"${batchLiteral(node)}" "${script}" %*`,
    "",
  ].join("\r\n");
}
