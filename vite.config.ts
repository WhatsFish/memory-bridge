import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The web SPA lives in ./web and is built into ./dist/web, which the CLI's
// Express server serves as static assets. In dev, `npm run dev:web` runs Vite
// with a proxy to the API server started by `npm run dev:server`.
export default defineConfig({
  root: "web",
  base: "/",
  plugins: [react()],
  build: {
    outDir: "../dist/web",
    emptyOutDir: true,
  },
  server: {
    port: 5199,
    proxy: {
      "/api": "http://127.0.0.1:7766",
    },
  },
});
