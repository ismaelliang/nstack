# Upstream

This repo is a personal fork of pstack (plugin name `pstack`).

- Upstream: https://github.com/cursor/plugins (`pstack/` directory)
- Local source clone: `/home/lyc/cursor-plugins/pstack`
- Base version: `0.15.51`
- Base commit: `aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb`
- License: MIT (see `LICENSE`, copyright Lauren Tan)

## Fork boundary

Upstream pstack files are kept as close to upstream as possible:

- `skills/*` (upstream skills and principles)
- `agents/`, `assets/`, `automations/`, `docs/guide/`, `docs/harness/`
- `LICENSE`

Personal additions live alongside upstream, not inside its skills:

- `skills/nathan-mode/` and the status / role skills (`project-status`, `task-status`, `worktree-status`, `branch-status`, `pr-status`, `criticizer`, `reviewer`, ...)
- `skills/principle-no-hardcoding/`
- `bin/`, `lib/`, `panel/` for the nat CLI, lifecycle store, and lifecycle panel
- `data/`, `evidence/`, `testdata/`, `docs/verify/`, `plans/`
- `CHARTER.md`, `MARKMAP.md`, `SUMMARY.md`

## Syncing upstream

1. Pull the cursor/plugins checkout.
2. Copy upstream `pstack/` files over this fork, excluding personal additions above.
3. Keep `plugin.json` / `.cursor-plugin/plugin.json` fork identity and update `Base version` / `Base commit` here.
4. Run the existing task-window checks: `node task-window/tools/verify-design.mjs` (from orca-plugin) and the nstack CLI smoke checks (`bin/nat status`, `bin/nat lifecycle`).
