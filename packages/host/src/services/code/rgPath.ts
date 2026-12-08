import path from "node:path";

/** A path rg printed, as clients name it: relative, with forward slashes. */
export function rgRelativePath(printed: string): string {
  const posix = path.sep === "\\" ? printed.replaceAll("\\", "/") : printed;

  return posix.replace(/^\.\//, "");
}
