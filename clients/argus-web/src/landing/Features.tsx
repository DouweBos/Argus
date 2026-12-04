import { CodeBlock } from "@argus/peacock";
import { Shot, type ShotPair } from "./Shot";
import { SHOTS } from "./shots";
import styles from "./Landing.module.css";

interface Feature {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  code?: { source: string; language: string };
  shot: ShotPair;
  alt: string;
}

const ARGUS_JSON = `{
  "setup": {
    "copy": [".claude"],
    "symlink": [".env.local"],
    "commands": ["pnpm install --frozen-lockfile"]
  },
  "run": [
    { "title": "Dev", "command": "pnpm dev --port $PORT", "restartOnRerun": true }
  ],
  "workspace_env": [
    { "name": "PORT", "base_value": 3000, "range": 100, "strategy": "sequential" }
  ]
}`;

const FEATURES: Feature[] = [
  {
    id: "worktrees",
    eyebrow: "Sessions",
    title: "One git worktree per session",
    body: "Every session is a worktree off the branch you pick, with its own agent, terminals, dev server port and device. Check in an .argus.json to declare what a fresh worktree needs.",
    code: { source: ARGUS_JSON, language: "json" },
    shot: SHOTS.flock,
    alt: "The Agents list in Argus: five agents on five branches, three running, one idle and one waiting for input",
  },
  {
    id: "review",
    eyebrow: "Git",
    title: "Review and stage by hunk",
    body: "Each session has a full git client: changed files, unified or split diffs, hunk-level staging, branches, stashes and commits. Merge the worktree back or open a pull request when it's ready.",
    shot: SHOTS.review,
    alt: "A session's Git tab in Argus: three changed Swift files and a diff with Stage Hunk and Discard Hunk",
  },
  {
    id: "remote",
    eyebrow: "Remote",
    title: "End-to-end encrypted, over any route",
    body: "Clients reach your Mac over the local network, Tailscale or a managed Cloudflare tunnel, tried in that order. Every connection is a Noise channel between the client and the host, so the tunnel only carries ciphertext.",
    shot: SHOTS.remote,
    alt: "Argus's Remote settings: local network, Tailscale and Cloudflare addresses, background push and paired devices with their permissions",
  },
];

export function Features() {
  return (
    <>
      {FEATURES.map((feature) => (
        <section key={feature.id} className={styles.section} id={feature.id}>
          <div className={styles.container}>
            <p className={styles.eyebrow}>{feature.eyebrow}</p>
            <h2 className={styles.sectionTitle}>{feature.title}</h2>
            <p className={styles.sectionBody}>{feature.body}</p>
            {feature.code && (
              <div className={styles.snippet}>
                <CodeBlock
                  code={feature.code.source}
                  language={feature.code.language}
                  tone="surface"
                />
              </div>
            )}
            <Shot shot={feature.shot} alt={feature.alt} />
          </div>
        </section>
      ))}
    </>
  );
}
