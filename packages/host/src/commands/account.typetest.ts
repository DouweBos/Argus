import type { Equal, Expect } from "./typeEquality";
import type { listRequests } from "@argus/account/approvals";
import type { applyPushedEntries } from "@argus/account/lifecycle";
import type { LinkSurface } from "@argus/account/link";
import type {
  deviceKey,
  getAccountStatus,
  linkLocalBegin,
  listHosts,
  listMembers,
  remoteAccountStatus,
} from "@argus/account/service";
import type { AccountRecord } from "@argus/account/store";
import type {
  AccountConfig,
  AccountDeviceKey,
  AccountHost,
  AccountJoinRequest,
  AccountLinkSurface,
  AccountLocalLinkOffer,
  AccountMemberInfo,
  AccountStatus,
  MethodResult,
} from "@argus/remote-protocol";
import type { z } from "zod";

export type AccountModelChecks = [
  Expect<Equal<Awaited<ReturnType<typeof getAccountStatus>>, AccountStatus>>,
  Expect<Equal<Awaited<ReturnType<typeof listHosts>>, AccountHost[]>>,
  Expect<Equal<ReturnType<typeof listMembers>, AccountMemberInfo[]>>,
  Expect<Equal<ReturnType<typeof deviceKey>, AccountDeviceKey | null>>,
  Expect<
    Equal<Awaited<ReturnType<typeof linkLocalBegin>>, AccountLocalLinkOffer>
  >,
  Expect<Equal<AccountRecord["config"], AccountConfig>>,
  // `paired` and `server_tray` start in-process, never through the command.
  Expect<
    Equal<Exclude<LinkSurface, "paired" | "server_tray">, AccountLinkSurface>
  >,
  Expect<
    Equal<
      ReturnType<typeof remoteAccountStatus>,
      z.infer<(typeof MethodResult)["account.status"]>
    >
  >,
  Expect<Equal<Awaited<ReturnType<typeof listRequests>>, AccountJoinRequest[]>>,
  Expect<
    Equal<
      Awaited<ReturnType<typeof applyPushedEntries>>,
      z.infer<(typeof MethodResult)["account.sync"]>
    >
  >,
];
