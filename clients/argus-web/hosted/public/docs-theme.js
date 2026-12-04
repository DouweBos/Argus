// The docs follow the system's light or dark scheme, like the landing page.
const root = document.documentElement;
const dark = window.matchMedia("(prefers-color-scheme: dark)");
const apply = () => {
  root.dataset.theme = dark.matches ? "dark" : "light";
};
apply();
dark.addEventListener("change", apply);
