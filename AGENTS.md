# AGENTS.md — mw-subject (fork of T3 Code)

A Node WebSocket server (`t3`) wrapping provider CLIs and agents, serving web,
desktop (Electron), and mobile (React Native) clients. Upstream philosophy lives in
`docs/internals/`; this file is the operational minimum.

**you** = the agent reading this. **we** = maintainers. **user** = the person driving
agents. Domain glossary: `docs/internals/00_glossary.md`.

## The three ways to hurt yourself

1. **Killing by pattern.** Never `pkill -f`, `pgrep | kill`, or kill a PID found by
   matching a name, path, or worktree. Your own process has this worktree's path in
   its argv. Kill only a PID you captured at spawn, or the port owner from
   `ss -H -ltnp` after confirming `/proc/<pid>/cwd` is your worktree.
2. **Writing to the live install.** `~/.t3/userdata` is the developer's real database,
   in use while you work. Reading or copying is fine. Never start a server against it,
   never open it read-write, never clean it.
3. **Baking in origins.** Never set `VITE_HTTP_URL` or `VITE_WS_URL` for dev. Dev is
   single-origin and Vite proxies `/api`, `/ws`, `/oauth`, `/.well-known`.

## Hit every surface

The most common defect is a change that works on the path you tested and is missing
everywhere else. Before calling frontend work done, say which of these applied:

- **Entry points** — chat view, settings, command palette, keybindings. One is not all.
- **Clients** — web, desktop (Electron IPC), `apps/mobile`, `apps/mobile-nitro`.
  Shared logic lives in `packages/client-runtime`.
- **Providers** — every adapter needs a decision, even "not supported here".
- **Contracts** — wire changes go in `packages/contracts`.
- **Reverse states** — every way in needs a way out and a way to see it.
- **Connection modes** — local, relay, tunnel; multi-device, multi-environment.
- **i18n** — `apps/{web,mobile}/src/i18n/translations` (`vp run i18n:generate`).

## Dev servers and test data

- **Worktree setup:** wait while `.t3/setup-running` names a live PID; do not run
  `vp i` concurrently. No `.t3/setup-*` marker → run `vp i` yourself.
- **Process lifecycle:** start servers from your own shell so they exit with your
  session. Never `nohup`, `setsid`, `systemd-run`, or `tmux` unless asked.
- **Sharing:** wait for `pairingUrl:` and hand the full URL over. Never open it yourself
  or consume the one-time link. Re-mint with `node apps/server/src/bin.ts pair`.
- **Test data:** copy (never symlink) and refresh `statev2.sqlite`, not `state.sqlite`.
- **Extra checkouts:** `git worktree add` next to this worktree, not `/tmp`; remove after.

## Verifying

- Before pushing: `vp run check:changed`. **Do not run repo-wide checks** (`vp check`,
  `vp run -r test`, `vp run -r typecheck`) unless asked — CI owns the full suite.
- Iterate: `vp test run <files>` (`-t "<name>"` for large files), `vp run typecheck`.
- User-visible frontend change: one integrated pass in a real client (`test-t3-app`,
  `test-t3-mobile`; primary agent only — subagents do not launch dev servers). Use the
  free `Replay (dev)` provider unless the change needs a real one.
- Proof of a fix is not automatically a test. Commit a new test only when it clears
  the keep bar in `docs/internals/15_testing.md`.

## Pull requests

- Never open a PR unless the developer explicitly asks.
- `origin` is not always GitHub: check `git remote get-url origin` first.
- Conventional titles, plain language: `fix(web): new threads no longer spike CPU`.
- Body: the problem, then the fix; list your proof; end with model and harness.
- UI changes need before/after images. Upload evidence; never commit PR-only assets.
- One request is one PR. When babysitting: call `watch_pull_request` and end your turn.
  Never poll or sleep.

## Where code lives

- `apps/server` — WebSocket, event-sourced orchestration, providers, checkpointing.
- `apps/web` — React/Vite. `apps/desktop` wraps it. `apps/mobile`, `apps/mobile-nitro`.
- `packages/contracts` — Effect/Schema wire contracts. `packages/shared` — utils.
- `.repos/` — vendored read-only references. Never edit or import them.

Read the matching `docs/internals/NN_*.md` before changing an area; code review
enforces them. Docs exist for reasons the code cannot show — do not append another
account of new behavior, rewrite the affected text.

## House rules that override the upstream text

`WARP.md` at the workspace root wins on precedence, safety, truth, and branch policy.
Where this file and `WARP.md` disagree, `WARP.md` decides.
