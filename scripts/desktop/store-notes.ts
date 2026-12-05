/**
 * Put this release's desktop notes into a Microsoft Store submission's
 * metadata (`msstore submission get`), as every listing's "What's new".
 *
 *   tsx scripts/desktop/store-notes.ts <metadata.json> <release-notes-desktop.md>
 *
 * No notes leaves the metadata as it is.
 */

import fs from "node:fs";

// Partner Center's limit for "What's new in this version".
const MAX_LENGTH = 1500;

const [metadataFile, notesFile] = process.argv.slice(2);
if (!metadataFile || !notesFile) {
  throw new Error("usage: store-notes <metadata.json> <notes.md>");
}
const notes = fs.existsSync(notesFile)
  ? fs.readFileSync(notesFile, "utf8").trim().slice(0, MAX_LENGTH)
  : "";
if (notes) {
  const metadata: unknown = JSON.parse(fs.readFileSync(metadataFile, "utf8"));
  let listings = 0;
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
    } else if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if ("releaseNotes" in record) {
        record.releaseNotes = notes;
        listings += 1;
      }
      Object.values(record).forEach(visit);
    }
  };
  visit(metadata);
  if (listings === 0) {
    throw new Error(`no releaseNotes field in ${metadataFile}`);
  }
  fs.writeFileSync(metadataFile, JSON.stringify(metadata));
  process.stdout.write(`[store-notes] set ${listings} listing(s)\n`);
}
