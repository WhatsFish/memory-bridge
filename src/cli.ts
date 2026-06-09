import { Command } from "commander";
import { resolveConfig } from "./core/config.js";
import { buildAgents, getById, queryItems, scanAll, snapshot } from "./core/store.js";
import { getAdapter } from "./core/adapters/index.js";
import { applyMigration, findTarget, planMigration } from "./core/migrate.js";
import { Trash } from "./core/trash.js";
import { startServer } from "./server/index.js";
import { ensureDir, tildify } from "./core/util.js";
import { VERSION } from "./version.js";

const program = new Command();

program
  .name("memory-bridge")
  .description("Browse, prune, and transplant local coding-agent memory between Claude Code and GitHub Copilot CLI.")
  .version(VERSION);

program
  .command("serve")
  .description("Start the local web UI for browsing, pruning, and migrating memory.")
  .option("-p, --port <n>", "port to bind", (v) => Number(v))
  .option("--host <h>", "host to bind", "127.0.0.1")
  .option("--no-open", "(reserved) do not attempt to open a browser")
  .action(async (opts) => {
    const cfg = resolveConfig({ port: opts.port, host: opts.host });
    ensureDir(cfg.dataDir);
    const { items, agents } = snapshot(cfg);
    const server = await startServer(cfg);
    console.log(`\n  memory-bridge ${VERSION}`);
    console.log(`  ➜  ${server.url}`);
    for (const a of agents) {
      console.log(`     ${a.label}: ${a.counts.total} items (${a.counts.fact} facts, ${a.counts.instruction} docs)`);
    }
    console.log(`  scanning ${cfg.scanRoots.length} roots · ${items.length} memories · trash at ${tildify(cfg.trashDir, cfg.home)}`);
    console.log(`  press Ctrl+C to stop\n`);
  });

program
  .command("doctor")
  .description("Show detected agents, where their memory lives, and resolved config.")
  .action(() => {
    const cfg = resolveConfig();
    const { items, agents } = { items: scanAll(cfg), agents: buildAgents(cfg, scanAll(cfg)) };
    console.log(`memory-bridge ${VERSION}\n`);
    for (const a of agents) {
      console.log(`● ${a.label} [${a.id}]`);
      console.log(`    installed: ${a.installed ? "yes" : "no"}${a.binPath ? ` (${a.binPath})` : ""}`);
      console.log(`    memories:  ${a.counts.total} (${a.counts.fact} facts, ${a.counts.instruction} docs)`);
      for (const loc of a.locations) console.log(`    · ${loc.label}: ${loc.count}  ${tildify(loc.path, cfg.home)}`);
      for (const n of a.notes) console.log(`    ⚠ ${n.title}${n.url ? ` — ${n.url}` : ""}`);
      console.log("");
    }
    console.log("config:");
    console.log(`    claudeDir:   ${tildify(cfg.claudeDir, cfg.home)}`);
    console.log(`    claudeUser:  ${tildify(cfg.claudeUserMd, cfg.home)}`);
    console.log(`    copilotHome: ${tildify(cfg.copilotHome, cfg.home)}`);
    console.log(`    scanRoots:   ${cfg.scanRoots.length}`);
    console.log(`    dataDir:     ${tildify(cfg.dataDir, cfg.home)}`);
    console.log(`    total items: ${items.length}`);
  });

program
  .command("list")
  .description("List memories (optionally filtered).")
  .option("--agent <id>", "claude-code | copilot-cli")
  .option("--kind <kind>", "fact | instruction")
  .option("--scope <scope>", "user | project")
  .option("--type <type>", "user | feedback | project | reference")
  .option("--project <name>", "filter by project label")
  .option("-q, --query <text>", "full-text search")
  .option("--json", "output JSON")
  .action((opts) => {
    const cfg = resolveConfig();
    const items = queryItems(scanAll(cfg), { ...opts, q: opts.query });
    if (opts.json) {
      console.log(JSON.stringify(items, null, 2));
      return;
    }
    if (items.length === 0) {
      console.log("(no memories match)");
      return;
    }
    for (const i of items) {
      const tag = i.agent === "claude-code" ? "CC" : "GH";
      const k = i.kind === "fact" ? "fact" : "doc ";
      console.log(`${i.id}  ${tag} ${k}  ${i.title}`);
      const meta = [i.project, i.type, i.imported ? "imported" : ""].filter(Boolean).join(" · ");
      if (meta) console.log(`            ${meta}`);
    }
    console.log(`\n${items.length} memories`);
  });

program
  .command("show <id>")
  .description("Print one memory in full.")
  .action((id) => {
    const cfg = resolveConfig();
    const item = getById(cfg, id);
    if (!item) {
      console.error(`Not found: ${id}`);
      process.exitCode = 1;
      return;
    }
    console.log(`# ${item.title}`);
    console.log(`agent=${item.agent} kind=${item.kind} format=${item.format} scope=${item.scope}`);
    console.log(`project=${item.project ?? "-"} type=${item.type ?? "-"}`);
    console.log(`source=${item.sourcePath}\n`);
    console.log(item.raw);
  });

program
  .command("targets")
  .description("List import targets you can migrate memory into.")
  .action(() => {
    const cfg = resolveConfig();
    const targets = [getAdapter("claude-code"), getAdapter("copilot-cli")].flatMap((a) => a.importTargets(cfg));
    for (const t of targets) {
      console.log(`${t.id}`);
      console.log(`    ${t.label}  ${t.exists ? "" : "(will be created)"}`);
    }
  });

program
  .command("migrate")
  .description("Migrate selected memories into a target (dry-run unless --apply).")
  .requiredOption("--to <targetId>", "import target id (see `memory-bridge targets`)")
  .option("-i, --item <id...>", "memory id(s) to migrate", [])
  .option("--apply", "actually write the changes (default is a dry-run preview)")
  .action((opts) => {
    const cfg = resolveConfig();
    const items = scanAll(cfg);
    const req = { itemIds: opts.item as string[], targetId: opts.to as string };
    if (req.itemIds.length === 0) {
      console.error("Provide at least one --item <id>.");
      process.exitCode = 1;
      return;
    }
    const target = findTarget(cfg, req.targetId);
    if (!target) {
      console.error(`Unknown target: ${req.targetId} (see \`memory-bridge targets\`)`);
      process.exitCode = 1;
      return;
    }
    if (!opts.apply) {
      const plan = planMigration(cfg, items, req);
      console.log(`DRY RUN → ${target.label}\n`);
      for (const e of plan.entries) {
        console.log(`  [${e.status}] ${e.action}  ${e.itemTitle}  → ${tildify(e.targetPath, cfg.home)}`);
        if (e.message) console.log(`        ${e.message}`);
      }
      for (const d of plan.diffs) {
        console.log(`\n--- ${tildify(d.path, cfg.home)}`);
        console.log(renderDiff(d.before, d.after));
      }
      for (const w of plan.warnings) console.log(`  ⚠ ${w}`);
      console.log(`\nRe-run with --apply to write these changes.`);
      return;
    }
    const trash = new Trash(cfg);
    const result = applyMigration(cfg, items, req, trash);
    if (result.error) {
      console.error(`Failed: ${result.error}`);
      process.exitCode = 1;
      return;
    }
    for (const c of result.changelog) console.log(`  ${c}`);
    console.log(`\nDone. ${result.backups.length} file(s) backed up to trash before writing.`);
  });

program
  .command("rm <id>")
  .description("Soft-delete a memory (moves it to the restorable trash).")
  .action((id) => {
    const cfg = resolveConfig();
    const item = getById(cfg, id);
    if (!item) {
      console.error(`Not found: ${id}`);
      process.exitCode = 1;
      return;
    }
    if (!item.deletable) {
      console.error(`Not deletable: ${item.title} (edit the instruction file instead).`);
      process.exitCode = 1;
      return;
    }
    const entry = getAdapter(item.agent).remove(cfg, item, new Trash(cfg));
    console.log(`Trashed "${item.title}". Restore id: ${entry.id}`);
  });

program
  .command("trash")
  .description("List trashed memories; restore or purge by id.")
  .option("--restore <id>", "restore a trashed memory")
  .option("--purge <id>", "permanently delete a trashed memory")
  .action((opts) => {
    const cfg = resolveConfig();
    const trash = new Trash(cfg);
    if (opts.restore) {
      const r = trash.restore(opts.restore);
      console.log(r.message);
      process.exitCode = r.ok ? 0 : 1;
      return;
    }
    if (opts.purge) {
      const r = trash.purge(opts.purge);
      console.log(r.message);
      process.exitCode = r.ok ? 0 : 1;
      return;
    }
    const entries = trash.list();
    if (entries.length === 0) {
      console.log("(trash is empty)");
      return;
    }
    for (const e of entries) {
      console.log(`${e.id}  ${e.reason}  ${e.title}`);
      console.log(`            ${tildify(e.originalPath, cfg.home)}  (${e.deletedAt})`);
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err?.message ?? err);
  process.exitCode = 1;
});

/** Minimal common-prefix/suffix diff, good enough for CLI previews of block appends. */
function renderDiff(before: string, after: string): string {
  if (before === after) return "  (no change)";
  const a = before.split("\n");
  const b = after.split("\n");
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const removed = a.slice(pre, a.length - suf);
  const added = b.slice(pre, b.length - suf);
  const lines: string[] = [];
  if (pre > 0) lines.push(`  … ${pre} unchanged line(s)`);
  for (const r of removed) lines.push(`- ${r}`);
  for (const ad of added) lines.push(`+ ${ad}`);
  if (suf > 0) lines.push(`  … ${suf} unchanged line(s)`);
  return lines.join("\n");
}
