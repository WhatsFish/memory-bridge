# memory-bridge

A local CLI tool that lets you **browse, search, prune, and transplant the memory of your coding agents** — currently **Claude Code** and **GitHub Copilot CLI**. Run it, open the web UI, see every memory both agents keep on your machine in one place, delete the stale or wrong ones, and migrate the good ones from one agent into the other.

> Everything is local. memory-bridge never sends your memory anywhere; it only reads and writes files already on your disk.

## What it understands

Each agent keeps two different kinds of memory. memory-bridge normalizes both into one model:

| | Instruction memory (docs loaded verbatim) | Fact memory (atomic, recalled) |
|---|---|---|
| **Claude Code** | `~/CLAUDE.md`, project `CLAUDE.md` / `CLAUDE.local.md` | `~/.claude/projects/*/memory/*.md` (+ `MEMORY.md` index) |
| **GitHub Copilot CLI** | `~/.copilot/copilot-instructions.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/instructions/**` | **GitHub Copilot Memory service — cloud, account-level** |

**About Copilot's cloud memory.** Copilot CLI's true cross-session memory (your user preferences + repository facts) lives in the GitHub Copilot Memory service — in your GitHub account, not on disk — and is managed in the GitHub UI (https://github.com/settings/copilot/memory). memory-bridge can't read or write it locally, so it surfaces an informational card linking the management UI rather than pretending to own it. The local, migratable Copilot surface is its **instruction files**.

## Install / build

```bash
npm install
npm run build      # builds the CLI bundle (dist/cli.js) and the web UI (dist/web)
```

Then run from the repo (or `npm link` to get a global `memory-bridge` / `mbr`).

## Usage

### Web UI
```bash
memory-bridge serve            # http://127.0.0.1:7766
memory-bridge serve --port 8080
```
Browse all memories grouped by agent, full-text search and filter, view/edit/delete, and run a **migration wizard**: select memories, pick a target agent + location, preview the exact diff, then apply.

### CLI
```bash
memory-bridge doctor                 # detected agents, where memory lives, resolved config
memory-bridge list --agent claude-code --kind fact
memory-bridge list -q "nohup"        # full-text search
memory-bridge show <id>
memory-bridge targets                # import targets you can migrate into
memory-bridge migrate --to <targetId> --item <id> [--item <id> ...]   # dry-run preview
memory-bridge migrate --to <targetId> --item <id> --apply             # write it
memory-bridge rm <id>                # soft-delete to the restorable trash
memory-bridge trash                  # list trash
memory-bridge trash --restore <id>
memory-bridge trash --purge <id>
```

## Safety

- **Nothing is hard-deleted.** Deletes move the file into a restorable trash (`~/.local/share/memory-bridge/trash`), and Claude's `MEMORY.md` index line is recorded so a restore puts it back exactly.
- **Every migration is previewed as a diff** before you apply it, and every file it overwrites is backed up first. If an apply fails midway it rolls back.
- **Imports are idempotent.** Memory written into an instruction file is wrapped in a marked, individually-removable block keyed by source id, so re-importing updates in place instead of duplicating.
- **Writes only target documented files** (`AGENTS.md`, `copilot-instructions.md`, `CLAUDE.md`, Claude atomic `*.md`) — never an agent's private database or the cloud service.

## Safe testing against fixtures

Point the whole tool at a throwaway directory instead of your real home:

```bash
MEMORY_BRIDGE_HOME=/tmp/sandbox/home MEMORY_BRIDGE_DATA_DIR=/tmp/sandbox/data memory-bridge doctor
```

Overridable env vars: `MEMORY_BRIDGE_HOME`, `MEMORY_BRIDGE_CLAUDE_DIR`, `MEMORY_BRIDGE_CLAUDE_USER_MD`, `MEMORY_BRIDGE_COPILOT_HOME`, `MEMORY_BRIDGE_SCAN_ROOTS` (comma-separated), `MEMORY_BRIDGE_DATA_DIR`, `MEMORY_BRIDGE_PORT`, `MEMORY_BRIDGE_HOST`. memory-bridge also honors Copilot's own `COPILOT_HOME` and `COPILOT_CUSTOM_INSTRUCTIONS_DIRS`.

## Architecture

```
src/
  cli.ts                 commander CLI (serve, doctor, list, show, targets, migrate, rm, trash)
  core/
    types.ts             the shared contract every layer composes against
    config.ts            resolve config from overrides → env → defaults
    markdown.ts          frontmatter, MEMORY.md index, idempotent managed blocks
    pathcodec.ts         encode/decode Claude's <encoded-cwd> project dir names
    trash.ts             reversible delete + pre-write backup + restore
    store.ts             aggregate + search across adapters
    migrate.ts           plan → fold per-file diffs → atomic apply with rollback
    adapters/
      claude.ts          Claude Code: atomic memories + CLAUDE.md docs
      copilot.ts         Copilot CLI: AGENTS.md / copilot-instructions / .github
  server/
    api.ts               JSON API (Express)
    index.ts             static SPA + API server
web/                     Vite + React + Tailwind single-page UI
```

Adding another agent = one file implementing the `Adapter` interface in `src/core/adapters/`.
