/**
 * Recognizes stacked branches from the repository alone: the commit graph,
 * reflogs and pull requests, so stacks made with plain `git checkout -b` show
 * up too. A subset of Grove's recognizer: no patch-ids, duplicates or squashes.
 */

import type { SessionPullRequest } from "./models";

/** A branch's newest pull request, as the code host last reported it. */
export interface BranchPullRequest extends SessionPullRequest {
  /** The branch it merges into. */
  base?: string | null;
  /** The commit its head pointed at; after a merge, what the host holds of the branch. */
  head_sha?: string | null;
}

/** Commits off trunk, children first: `git rev-list --parents --topo-order`. */
export interface StackGraph {
  order: string[];
  parents: Map<string, string[]>;
}

export interface StackInput {
  trunk: string;
  /** Local branch → tip. */
  tips: Map<string, string>;
  graph: StackGraph;
  /** Commits each branch pointed at before its tip, from its reflog. */
  formerTips: Map<string, Set<string>>;
  /** Branch → the branch its reflog says it was created from, when named. */
  createdFrom?: Map<string, string>;
  /** Branches whose reflog shows nothing since they were created: no commits of their own yet. */
  unmoved?: Set<string>;
  pullRequests: Map<string, BranchPullRequest>;
}

export type StackLayerHealth = "needs_restack" | "parent_merged";

export interface StackLayer {
  branch: string;
  tip: string;
  /** The parent's last commit, or the trunk commit the bottom layer grew from. */
  base: string;
  parent: string | null;
  commit_count: number;
  pull_request: SessionPullRequest | null;
  health: StackLayerHealth[];
  is_current: boolean;
  depth: number;
}

export interface SessionStack {
  trunk: string;
  /** Bottom first, each layer followed by the ones built on it. */
  layers: StackLayer[];
}

type Evidence = "diverged" | "graph" | "none" | "pull_request_base" | "reflog";

export interface Resolution {
  parent: string | null;
  base: string;
  commits: string[];
  evidence: Evidence;
}

/** Above this many commits off trunk, recognition costs more than it's worth. */
export const STACK_COMMIT_LIMIT = 20_000;

export function parseStackGraph(output: string): StackGraph {
  const graph: StackGraph = { order: [], parents: new Map() };
  for (const line of output.split("\n")) {
    const [sha, ...parents] = line.trim().split(" ");
    if (sha) {
      graph.order.push(sha);
      graph.parents.set(sha, parents);
    }
  }

  return graph;
}

/** Which candidate tips reach which commits, as bitsets. */
class Dag {
  readonly candidates: string[];
  private readonly index = new Map<string, number>();
  private readonly parents: string[][];
  private readonly candidateIndex = new Map<string, number>();
  private readonly branchesAt = new Map<string, string[]>();
  private readonly formerOwners = new Map<string, string[]>();
  private readonly words: number;
  private readonly reach: Uint32Array;
  private readonly sizes: number[];

  constructor(private readonly input: StackInput) {
    const { order } = input.graph;
    order.forEach((sha, i) => this.index.set(sha, i));
    this.parents = order.map((sha) => input.graph.parents.get(sha) ?? []);
    this.candidates = [...input.tips.entries()]
      .filter(([name, tip]) => name !== input.trunk && this.index.has(tip))
      .map(([name]) => name)
      .sort();
    this.candidates.forEach((name, i) => {
      this.candidateIndex.set(name, i);
      const tip = this.tip(name);
      this.branchesAt.set(tip, [...(this.branchesAt.get(tip) ?? []), name]);
      for (const sha of input.formerTips.get(name) ?? []) {
        if (sha !== tip) {
          this.formerOwners.set(sha, [
            ...(this.formerOwners.get(sha) ?? []),
            name,
          ]);
        }
      }
    });
    this.words = Math.max(1, Math.ceil(this.candidates.length / 32));
    this.reach = new Uint32Array(order.length * this.words);
    this.sizes = this.candidates.map(() => 0);
    this.propagate();
  }

  private tip(name: string): string {
    return this.input.tips.get(name) ?? "";
  }

  /** Marks each tip, then hands every commit's candidates to its parents; children come first. */
  private propagate(): void {
    this.candidates.forEach((name, c) => {
      const commit = this.index.get(this.tip(name))!;
      this.reach[commit * this.words + (c >>> 5)] |= 1 << (c & 31);
    });
    for (let commit = 0; commit < this.parents.length; commit++) {
      for (const parent of this.parents[commit]) {
        const target = this.index.get(parent);
        if (target === undefined) {
          continue;
        }
        for (let w = 0; w < this.words; w++) {
          this.reach[target * this.words + w] |=
            this.reach[commit * this.words + w];
        }
      }
      for (const c of this.reaching(commit)) {
        this.sizes[c]++;
      }
    }
  }

  private reaching(commit: number): number[] {
    const out: number[] = [];
    for (let w = 0; w < this.words; w++) {
      let bits = this.reach[commit * this.words + w];
      while (bits !== 0) {
        const bit = 31 - Math.clz32(bits & -bits);
        out.push(w * 32 + bit);
        bits &= bits - 1;
      }
    }

    return out;
  }

  /** Candidates whose history holds `name`'s tip: itself, same-tip branches and layers above. */
  private above(name: string): Set<number> {
    const commit = this.index.get(this.tip(name));

    return new Set(commit === undefined ? [] : this.reaching(commit));
  }

  private isBelow(other: string, above: Set<number>): boolean {
    const c = this.candidateIndex.get(other);

    return c !== undefined && !above.has(c);
  }

  /**
   * Same-tip branches lowest first: one whose PR targets, or that was created
   * from, another in the group sits above it, and a branch just created sits
   * above one that has moved.
   */
  private ordered(names: string[]): string[] {
    if (names.length < 2) {
      return names;
    }
    const group = new Set(names);
    const below = (name: string) =>
      this.input.pullRequests.get(name)?.base ??
      this.input.createdFrom?.get(name);
    const depth = (name: string, seen: Set<string>): number => {
      const base = below(name);

      return base && group.has(base) && !seen.has(base)
        ? 1 + depth(base, new Set([...seen, name]))
        : 0;
    };
    const fresh = (name: string) => (this.input.unmoved?.has(name) ? 1 : 0);

    return [...names].sort(
      (a, b) =>
        depth(a, new Set()) - depth(b, new Set()) ||
        fresh(a) - fresh(b) ||
        (a < b ? -1 : 1),
    );
  }

  private fewestCommits(names: string[]): string | undefined {
    const size = (n: string) => this.sizes[this.candidateIndex.get(n)!];

    return [...names].sort((a, b) => size(a) - size(b) || (a < b ? -1 : 1))[0];
  }

  /** First-parent steps from `branch`'s tip down to `sha`; null when that walk misses it. */
  private commitsAbove(sha: string, branch: string): number | null {
    let steps = 0;
    let current: string | undefined = this.tip(branch);
    while (current !== undefined && current !== sha) {
      const position = this.index.get(current);
      if (position === undefined) {
        return null;
      }
      steps++;
      current = this.parents[position][0];
    }

    return current === undefined ? null : steps;
  }

  /**
   * First-parent walk from the tip: the nearest other tip is the parent; a
   * former tip or a shared commit means the parent moved on without this layer.
   */
  walk(name: string): Resolution {
    const tip = this.tip(name);
    const group = this.ordered(this.branchesAt.get(tip) ?? [name]);
    const position = group.indexOf(name);
    if (position > 0) {
      return {
        parent: group[position - 1],
        base: tip,
        commits: [],
        evidence: "graph",
      };
    }
    const above = this.above(name);
    const walked: string[] = [];
    let current: string | undefined = tip;
    while (current !== undefined) {
      const commit = this.index.get(current);
      if (commit === undefined) {
        break;
      }
      if (current !== tip) {
        const here = (this.branchesAt.get(current) ?? []).filter((b) =>
          this.isBelow(b, above),
        );
        const parent = this.ordered(here).at(-1);
        if (parent) {
          return { parent, base: current, commits: walked, evidence: "graph" };
        }
      }
      // Sitting on another branch's old tip only makes this a copy of it when
      // it never moved; a branch with history of its own walks on down.
      const owners =
        current !== tip || this.input.unmoved?.has(name)
          ? (this.formerOwners.get(current) ?? [])
          : [];
      const former = this.fewestCommits(
        owners.filter((b) => b !== name && this.isBelow(b, above)),
      );
      if (former) {
        return {
          parent: former,
          base: current,
          commits: walked,
          evidence: "reflog",
        };
      }
      if (current !== tip) {
        const sha = current;
        // Both sides of a fork reach the commit it grew from; the side with fewer commits past it is the parent.
        const shared = this.reaching(commit)
          .filter((c) => !above.has(c))
          .map((c) => this.candidates[c])
          .filter((other) => {
            const steps = this.commitsAbove(sha, other);

            return steps !== null && steps < walked.length;
          });
        const parent = this.fewestCommits(shared);
        if (parent) {
          return {
            parent,
            base: sha,
            commits: walked,
            evidence: "diverged",
          };
        }
      }
      walked.push(current);
      current = this.parents[commit][0];
    }

    return {
      parent: null,
      base: current ?? "",
      commits: walked,
      evidence: "none",
    };
  }

  /** Still on trunk: the open PR's base branch, when that branch sits below. */
  fallback(name: string, resolution: Resolution): Resolution {
    const base = this.input.pullRequests.get(name)?.base;
    if (
      base &&
      base !== this.input.trunk &&
      this.isBelow(base, this.above(name))
    ) {
      return { ...resolution, parent: base, evidence: "pull_request_base" };
    }

    return resolution;
  }
}

/** Each candidate branch's parent, cycles broken. */
export function resolveBranches(input: StackInput): Map<string, Resolution> {
  const dag = new Dag(input);
  const resolutions = new Map<string, Resolution>();
  for (const name of dag.candidates) {
    const walked = dag.walk(name);
    resolutions.set(
      name,
      walked.parent === null ? dag.fallback(name, walked) : walked,
    );
  }
  // A branch that never moved, sitting exactly on another's former tip, is a
  // copy kept from before a rebase (`backup/…`), not a layer.
  // Layers still built on the copy sit on the branch it copied, behind it.
  const copies = new Map<string, Resolution>();
  for (const [name, r] of resolutions) {
    if (r.evidence === "reflog" && r.commits.length === 0) {
      copies.set(name, r);
      resolutions.delete(name);
    }
  }
  for (const [name, r] of resolutions) {
    const copy = r.parent === null ? undefined : copies.get(r.parent);
    if (copy) {
      resolutions.set(name, { ...r, parent: copy.parent, evidence: "reflog" });
    }
  }
  for (const name of [...resolutions.keys()].sort()) {
    const seen = new Set([name]);
    let next = resolutions.get(name)?.parent ?? null;
    while (next !== null && resolutions.has(next)) {
      if (seen.has(next)) {
        resolutions.set(name, {
          ...resolutions.get(name)!,
          parent: null,
          evidence: "none",
        });
        break;
      }
      seen.add(next);
      next = resolutions.get(next)?.parent ?? null;
    }
  }

  return resolutions;
}

function parentMerged(
  layer: string,
  resolution: Resolution,
  input: StackInput,
): boolean {
  const parent = resolution.parent;
  if (!parent) {
    return false;
  }
  const pr = input.pullRequests.get(parent);
  if (pr?.state !== "merged") {
    return false;
  }
  // Merged at the commit the layer still builds on, or at any of its own.
  const ours = new Set([resolution.base, ...resolution.commits]);

  return (
    !pr.head_sha ||
    ours.has(pr.head_sha) ||
    pr.head_sha === input.tips.get(parent) ||
    input.pullRequests.get(layer)?.base === parent
  );
}

/**
 * Layers whose pull request merged at their current tip: they're on the trunk
 * now (a squash merge never puts their commits there), so the stack drops them.
 * The checked-out layer stays, or the stack would vanish from under it.
 */
function landedLayers(
  resolutions: Map<string, Resolution>,
  input: StackInput,
  current: string,
): Set<string> {
  const landed = new Set<string>();
  for (const name of resolutions.keys()) {
    const pr = input.pullRequests.get(name);
    if (
      name !== current &&
      pr?.state === "merged" &&
      (!pr.head_sha || pr.head_sha === input.tips.get(name))
    ) {
      landed.add(name);
    }
  }

  return landed;
}

/** The stack `current` belongs to: its whole tree of layers, or null under two layers. */
export function assembleStack(
  resolutions: Map<string, Resolution>,
  input: StackInput,
  current: string,
): SessionStack | null {
  if (!resolutions.has(current)) {
    return null;
  }
  const landed = landedLayers(resolutions, input, current);
  // Layers built on a landed one sit on the nearest layer below it still open.
  const parentOf = (name: string) => {
    let parent = resolutions.get(name)?.parent ?? null;
    while (parent !== null && landed.has(parent)) {
      parent = resolutions.get(parent)?.parent ?? null;
    }

    return parent !== null && resolutions.has(parent) ? parent : null;
  };
  let root = current;
  for (let p = parentOf(root); p !== null; p = parentOf(root)) {
    root = p;
  }
  const children = new Map<string, string[]>();
  for (const name of [...resolutions.keys()].sort()) {
    const parent = landed.has(name) ? null : parentOf(name);
    if (parent !== null) {
      children.set(parent, [...(children.get(parent) ?? []), name]);
    }
  }
  const layers: StackLayer[] = [];
  const visit = (name: string, depth: number) => {
    const r = resolutions.get(name)!;
    const health: StackLayerHealth[] = [];
    if (r.evidence !== "graph" && r.evidence !== "none") {
      health.push("needs_restack");
    }
    if (parentMerged(name, r, input)) {
      health.push("parent_merged");
    }
    const pr = input.pullRequests.get(name);
    layers.push({
      branch: name,
      tip: input.tips.get(name) ?? "",
      base: r.base,
      parent: parentOf(name),
      commit_count: r.commits.length,
      pull_request: pr
        ? { number: pr.number, state: pr.state, url: pr.url }
        : null,
      health,
      is_current: name === current,
      depth,
    });
    // A straight line stays level; only a fork's branches step in.
    const next = children.get(name) ?? [];
    for (const child of next) {
      visit(child, next.length > 1 ? depth + 1 : depth);
    }
  };
  visit(root, 0);

  return layers.length > 1 ? { trunk: input.trunk, layers } : null;
}

export function recognizeStack(
  input: StackInput,
  current: string,
): SessionStack | null {
  return assembleStack(resolveBranches(input), input, current);
}

/**
 * The line of layers the Stack scope spans: from the bottom through the
 * current layer, then on up through each layer's first child.
 */
export function stackLine(stack: SessionStack): StackLayer[] {
  const byBranch = new Map(stack.layers.map((l) => [l.branch, l]));
  const current = stack.layers.find((l) => l.is_current) ?? stack.layers[0];
  const line: StackLayer[] = [];
  for (
    let l: StackLayer | undefined = current;
    l;
    l = l.parent ? byBranch.get(l.parent) : undefined
  ) {
    line.unshift(l);
  }
  for (
    let child = stack.layers.find((l) => l.parent === current.branch);
    child;
    child = stack.layers.find((l) => l.parent === child!.branch)
  ) {
    line.push(child);
  }

  return line;
}
