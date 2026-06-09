import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// Resolve content globs relative to THIS config file rather than the process
// cwd. `npm run build:web` runs from the repo root (cwd != web/), so plain
// "./src/**" globs would otherwise scan the backend and emit empty CSS.
const here = dirname(fileURLToPath(import.meta.url));

/** @type {import('tailwindcss').Config} */
export default {
  content: [resolve(here, "index.html"), resolve(here, "src/**/*.{ts,tsx}")],
  theme: {
    extend: {
      colors: {
        claude: "#d97757",
        copilot: "#6e7681",
      },
    },
  },
  plugins: [],
};
