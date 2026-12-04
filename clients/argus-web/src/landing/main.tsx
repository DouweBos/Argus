import "@argus/peacock/tokens.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Landing } from "./Landing";

// Argus's own amber, in whichever scheme the system asks for; the app keeps the user's saved theme.
const root = document.documentElement;
const dark = window.matchMedia("(prefers-color-scheme: dark)");
const applyScheme = () => {
  root.dataset.theme = dark.matches ? "dark" : "light";
};
root.dataset.colorTheme = "amber";
applyScheme();
dark.addEventListener("change", applyScheme);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
