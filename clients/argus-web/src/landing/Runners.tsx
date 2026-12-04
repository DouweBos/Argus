import { Chip, CodeBlock } from "@argus/peacock";
import { CLI_DOCS_URL } from "./links";
import styles from "./Landing.module.css";

const RUNNERS = [
  "Claude Code",
  "Codex",
  "Cursor",
  "Gemini CLI",
  "OpenCode",
  "Kiro",
  "Antigravity",
  "Grok Build",
  "GitHub Copilot",
  "Qwen Code",
  "Kimi Code",
  "Goose",
  "Factory Droid",
  "DeepSeek Harness",
  "MiMo Code",
  "Any agent in the ACP Registry",
];

const CLI = `id=$(argus session new . "Update the changelog for the last release" --worktree main)
argus wait "$id" --timeout 1800
argus show "$id" --json | jq -r .result.result`;

export function Runners() {
  return (
    <>
      <section className={styles.section} id="runners">
        <div className={styles.container}>
          <p className={styles.eyebrow}>Runners</p>
          <h2 className={styles.sectionTitle}>
            Bring your own agent and your own subscription
          </h2>
          <p className={styles.sectionBody}>
            Argus starts the agent CLIs you already use, signed in with your own
            plan or API key. It doesn&apos;t resell tokens or sit between you and
            the model provider, and there&apos;s no Argus account needed to run
            agents on your Mac.
          </p>
          <ul className={styles.runners}>
            {RUNNERS.map((runner) => (
              <li key={runner}>
                <Chip>{runner}</Chip>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className={styles.section} id="cli">
        <div className={styles.container}>
          <p className={styles.eyebrow}>CLI and MCP</p>
          <h2 className={styles.sectionTitle}>Scriptable from a shell</h2>
          <p className={styles.sectionBody}>
            The argus command starts, messages and waits on agents, and its exit
            code tells your script whether the agent finished, failed or needs
            an answer. Agents get the same tools over MCP to spawn and review
            their own sub-agents.
          </p>
          <div className={styles.snippet}>
            <CodeBlock code={CLI} language="sh" tone="surface" />
          </div>
          <p className={styles.sectionNote}>
            <a href={CLI_DOCS_URL}>Command line and MCP reference</a>
          </p>
        </div>
      </section>
    </>
  );
}
