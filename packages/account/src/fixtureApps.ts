/**
 * Fixtures for member apps: a Proteus runner and phone join an Argus account,
 * the service relabelling an app is caught by the member's own signature, and
 * members from before apps read as Argus.
 */

import type { Fixture } from "./fixtureBuilder";
import type { AccountMember } from "@argus/remote-protocol";
import { makeProof, signMemberApp } from "@argus/remote-protocol";
import { Chain, device, host, keys, phone, type Keys } from "./fixtureChain";

export const runner = keys("00000000-0000-4000-8000-000000000020", 20);
export const proteusPhone = keys("00000000-0000-4000-8000-000000000021", 21);

function withApp(
  member: AccountMember,
  k: Keys,
  app: { id: string; label?: string },
): AccountMember {
  return { ...member, app: signMemberApp(member, app, k.sign_priv) };
}

function genesis(): Chain {
  // The phone predates apps: no `app`, so it reads as Argus.
  return new Chain().add(phone, {
    type: "genesis",
    member: device(phone, "Phone"),
  });
}

function add(chain: Chain, member: AccountMember, k: Keys): Chain {
  return chain.add(phone, {
    type: member.role === "host" ? "add_host" : "add_device",
    member,
    request_id: "",
    sas_commit: "",
    proof: makeProof(member, k.sign_priv),
  });
}

const runnerMember = () =>
  withApp(host(runner, "MacBook"), runner, {
    id: "proteus",
    label: "Proteus runner",
  });

export function appFixtures(): Fixture[] {
  const proteusDevice = withApp(device(proteusPhone, "iPhone"), proteusPhone, {
    id: "proteus",
  });
  const valid = add(
    add(genesis(), runnerMember(), runner),
    proteusDevice,
    proteusPhone,
  ).add(runner, { type: "rename", member_id: runner.id, name: "Studio" });

  // The service hands the approver a runner relabelled as Argus.
  const relabelled = runnerMember();
  relabelled.app = { ...relabelled.app!, id: "argus", label: undefined };
  delete relabelled.app.label;

  const malformed = runnerMember();
  malformed.app = { ...malformed.app!, id: "Proteus" };

  return [
    {
      name: "member_apps",
      description:
        "a Proteus runner and a Proteus phone join an account whose first phone predates apps",
      entries: valid.entries,
      expect: {
        ok: true,
        head_seq: 3,
        live_members: [phone.id, runner.id, proteusPhone.id].sort(),
      },
      apps: {
        [phone.id]: { id: "argus", label: "Argus" },
        [runner.id]: { id: "proteus", label: "Proteus runner" },
        [proteusPhone.id]: { id: "proteus", label: "Proteus" },
      },
    },
    {
      name: "member_app_relabelled",
      description:
        "the service relabels a Proteus runner as Argus before it is approved: its app signature fails",
      entries: add(genesis(), relabelled, runner).entries,
      expect: { ok: false, reason: "bad_signature", index: 1 },
    },
    {
      name: "member_app_malformed",
      description: "an app id that isn't a lowercase token is malformed",
      entries: add(genesis(), malformed, runner).entries,
      expect: { ok: false, reason: "malformed", index: 1 },
    },
  ];
}
