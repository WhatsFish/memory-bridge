import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// `npm run build:web` runs Vite from the repo root, so PostCSS's automatic
// tailwind.config.js lookup (which is cwd-relative) misses web/tailwind.config.js
// and falls back to Tailwind defaults (no custom colors, empty content). Point
// the plugin at this directory's config explicitly so it always loads.
const here = dirname(fileURLToPath(import.meta.url));

export default {
  plugins: {
    tailwindcss: { config: resolve(here, "tailwind.config.js") },
    autoprefixer: {},
  },
};
