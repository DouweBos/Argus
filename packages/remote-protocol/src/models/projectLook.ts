import { z } from "zod";

/**
 * The project-accent palette, in the order a path's hash indexes it. Each
 * client maps a key to its own light and dark shade; the wire never carries a hex.
 */
export const ProjectColor = z.enum([
  "blue",
  "violet",
  "teal",
  "amber",
  "red",
  "orange",
  "green",
  "pink",
  "cyan",
  "yellow",
]);
export type ProjectColor = z.infer<typeof ProjectColor>;

/** The icons a sidebar folder can wear instead of the plain folder. */
export const ProjectFolderIcon = z.enum([
  "briefcase",
  "house",
  "flask",
  "star",
  "globe",
  "phone",
  "server",
  "book",
  "code",
  "heart",
  "bolt",
  "paintbrush",
]);
export type ProjectFolderIcon = z.infer<typeof ProjectFolderIcon>;
