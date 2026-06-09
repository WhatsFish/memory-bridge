import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type ErrorRequestHandler } from "express";
import type { MbConfig } from "../core/types.js";
import { createApiRouter } from "./api.js";
import { VERSION } from "../version.js";

export interface RunningServer {
  url: string;
  close: () => void;
}

export function startServer(cfg: MbConfig): Promise<RunningServer> {
  const app = express();
  app.set("query parser", "simple"); // avoid bracket-nesting parser quirks on /api/memories
  app.use(express.json({ limit: "8mb" }));
  app.use("/api", createApiRouter(cfg));

  const webDir = resolveWebDir();
  if (webDir) {
    app.use(express.static(webDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      res.sendFile(path.join(webDir, "index.html"));
    });
  } else {
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      res.type("html").send(fallbackHtml(cfg));
    });
  }

  // Terminal error handler: turn body-parser failures (malformed JSON, payload too
  // large) into clean JSON instead of leaking an HTML stack trace.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const status = typeof err?.status === "number" ? err.status : typeof err?.statusCode === "number" ? err.statusCode : 500;
    const message =
      err?.type === "entity.too.large"
        ? "Request body too large."
        : status === 400
          ? "Invalid request body."
          : "Internal server error.";
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  };
  app.use(errorHandler);

  return new Promise((resolve, reject) => {
    const server = app.listen(cfg.port, cfg.host, () => {
      resolve({ url: `http://${cfg.host}:${cfg.port}`, close: () => server.close() });
    });
    server.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE") {
        reject(new Error(`Port ${cfg.port} is already in use. Try: memory-bridge serve --port <other>`));
      } else {
        reject(err);
      }
    });
  });
}

/** dist/web (after `npm run build:web`). Returns null when running from source (use Vite dev). */
function resolveWebDir(): string | null {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const candidate of [path.join(here, "web"), path.join(here, "..", "dist", "web")]) {
    if (fs.existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  return null;
}

function fallbackHtml(cfg: MbConfig): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>memory-bridge ${VERSION}</title>
<style>body{font-family:ui-monospace,monospace;max-width:46rem;margin:3rem auto;padding:0 1rem;line-height:1.6;color:#222}code{background:#f3f3f3;padding:.1rem .3rem;border-radius:3px}</style></head>
<body><h1>memory-bridge ${VERSION}</h1>
<p>The API is running at <code>${cfg.host}:${cfg.port}/api</code>, but the web UI bundle was not found.</p>
<p>Build it once: <code>npm run build</code>, then restart <code>memory-bridge serve</code>.</p>
<p>Quick API check: <a href="/api/agents">/api/agents</a></p></body></html>`;
}
