// Argus's own generated product shots (`pnpm shots`), the ones houwert.dev/argus shows.
import agentDark from "../../../../shots/out/agent@dark.png";
import agentLight from "../../../../shots/out/agent@light.png";
import flockDark from "../../../../shots/out/flock-poster@dark.png";
import flockLight from "../../../../shots/out/flock-poster@light.png";
import huddleDark from "../../../../shots/out/huddle-poster@dark.png";
import huddleLight from "../../../../shots/out/huddle-poster@light.png";
import remoteDark from "../../../../shots/out/remote-poster@dark.png";
import remoteLight from "../../../../shots/out/remote-poster@light.png";
import reviewDark from "../../../../shots/out/review-detail@dark.png";
import reviewLight from "../../../../shots/out/review-detail@light.png";
import type { ShotPair } from "./Shot";

export const SHOTS = {
  agent: { dark: agentDark, light: agentLight, width: 3200, height: 2000 },
  flock: { dark: flockDark, light: flockLight, width: 3200, height: 856 },
  review: { dark: reviewDark, light: reviewLight, width: 2170, height: 1328 },
  huddle: { dark: huddleDark, light: huddleLight, width: 3200, height: 2000 },
  remote: { dark: remoteDark, light: remoteLight, width: 3200, height: 2000 },
} satisfies Record<string, ShotPair>;
