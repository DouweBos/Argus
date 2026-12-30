import type { Equal, Expect } from "./typeEquality";
import type { HostDirectoryListing as HostListing } from "../services/file/hostBrowse";
import type {
  DirEntry as HostDirEntry,
  MentionDirEntry as HostMentionDirEntry,
} from "../services/file/operations";
import type {
  DirEntry,
  HostDirectoryListing,
  MentionDirEntry,
} from "@argus/remote-protocol";

export type FileModelChecks = [
  Expect<Equal<DirEntry, HostDirEntry>>,
  Expect<Equal<MentionDirEntry, HostMentionDirEntry>>,
  Expect<Equal<HostDirectoryListing, HostListing>>,
];
