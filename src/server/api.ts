import express, { type Request, type Response, type Router } from "express";
import type { MbConfig } from "../core/types.js";
import { Trash } from "../core/trash.js";
import { buildAgents, getById, queryItems, scanAll } from "../core/store.js";
import { getAdapter } from "../core/adapters/index.js";
import { applyMigration, findTarget, planMigration } from "../core/migrate.js";
import { adapters } from "../core/adapters/index.js";
import { VERSION } from "../version.js";

export function createApiRouter(cfg: MbConfig): Router {
  const router = express.Router();
  const trash = new Trash(cfg);

  const wrap =
    (fn: (req: Request, res: Response) => void) =>
    (req: Request, res: Response) => {
      try {
        fn(req, res);
      } catch (err) {
        res.status(500).json({ error: (err as Error).message });
      }
    };

  router.get(
    "/health",
    wrap((_req, res) => {
      res.json({ ok: true, version: VERSION, port: cfg.port });
    }),
  );

  router.get(
    "/agents",
    wrap((_req, res) => {
      const items = scanAll(cfg);
      res.json({ agents: buildAgents(cfg, items) });
    }),
  );

  router.get(
    "/targets",
    wrap((_req, res) => {
      const targets = adapters.flatMap((a) => {
        try {
          return a.importTargets(cfg);
        } catch {
          return [];
        }
      });
      res.json({ targets });
    }),
  );

  router.get(
    "/memories",
    wrap((req, res) => {
      const items = scanAll(cfg);
      const filtered = queryItems(items, req.query as Record<string, string>);
      res.json({ items: filtered, total: filtered.length, grandTotal: items.length });
    }),
  );

  router.get(
    "/memories/:id",
    wrap((req, res) => {
      const item = getById(cfg, String(req.params.id));
      if (!item) return res.status(404).json({ error: "Memory not found." });
      res.json({ item });
    }),
  );

  router.put(
    "/memories/:id",
    wrap((req, res) => {
      const item = getById(cfg, String(req.params.id));
      if (!item) return res.status(404).json({ error: "Memory not found." });
      if (!item.editable) return res.status(400).json({ error: "This memory is not editable." });
      const body = typeof req.body?.body === "string" ? req.body.body : null;
      if (body === null) return res.status(400).json({ error: "Expected { body: string }." });
      getAdapter(item.agent).writeEdit(cfg, item, body);
      res.json({ ok: true, item: getById(cfg, String(req.params.id)) });
    }),
  );

  router.delete(
    "/memories/:id",
    wrap((req, res) => {
      const item = getById(cfg, String(req.params.id));
      if (!item) return res.status(404).json({ error: "Memory not found." });
      if (!item.deletable) {
        return res.status(400).json({ error: "This memory cannot be deleted (edit the instruction file instead)." });
      }
      const entry = getAdapter(item.agent).remove(cfg, item, trash);
      res.json({ ok: true, trashEntry: entry });
    }),
  );

  router.post(
    "/migrate/preview",
    wrap((req, res) => {
      const { itemIds, targetId } = req.body ?? {};
      if (!Array.isArray(itemIds) || typeof targetId !== "string") {
        return res.status(400).json({ error: "Expected { itemIds: string[], targetId: string }." });
      }
      const plan = planMigration(cfg, scanAll(cfg), { itemIds, targetId });
      res.json({ plan });
    }),
  );

  router.post(
    "/migrate/apply",
    wrap((req, res) => {
      const { itemIds, targetId } = req.body ?? {};
      if (!Array.isArray(itemIds) || typeof targetId !== "string") {
        return res.status(400).json({ error: "Expected { itemIds: string[], targetId: string }." });
      }
      const result = applyMigration(cfg, scanAll(cfg), { itemIds, targetId }, trash);
      res.json({ result });
    }),
  );

  router.get(
    "/trash",
    wrap((_req, res) => {
      res.json({ entries: trash.list() });
    }),
  );

  router.post(
    "/trash/:id/restore",
    wrap((req, res) => {
      const result = trash.restore(String(req.params.id));
      res.status(result.ok ? 200 : 409).json(result);
    }),
  );

  router.delete(
    "/trash/:id",
    wrap((req, res) => {
      const result = trash.purge(String(req.params.id));
      res.status(result.ok ? 200 : 404).json(result);
    }),
  );

  return router;
}

// expose for cli usage
export { findTarget };
