# Fase 0 — Findings (spike Work Mode)

Status: static verification selesai; spike runtime **blocked** di lingkungan ini.

## Lingkungan (bukti blocked T0.01–T0.07)

- `ss -H -ltnp | grep -E ':(3000|3001|5173)\b'` → kosong (tidak ada dev server).
- `command -v claude` → absent; `command -v codex` → absent; `opencode` → `/root/.opencode/bin/opencode` (tanpa server tidak ada turn yang bisa dijalankan).
- Tidak ada marker `.t3/setup-*`.
- Task T0.01–T0.07 ditandai `blocked` di `task.json` dengan alasan ini. Jalankan ulang di mesin dengan dev server + provider ter-login.

## Verifikasi statis

| # | Temuan | Bukti |
| --- | --- | --- |
| 1 | Project non-Git sudah didukung | `ThreadLaunchService.ts:567` `isNonGitProject` |
| 2 | Strategi non-repo otomatis jadi root | `ThreadLaunchService.ts:1941-1945` `resolveClientWorkspaceStrategy`: `if (!(yield* isNonGitProject(...))) return strategy;` |
| 3 | Checkpoint no-op di folder non-Git | `CheckpointService.ts:502`: return awal bila `!checkpointStore.isGitRepository(cwd)` |
| 4 | UI menyembunyikan kontrol Git saat non-repo | `BranchToolbar.logic.ts:86` `offersWorkspaceModes`: `!isScratchProject && (isGitRepo || tracksGitRepositories)` |
| 5 | DiffPanel punya empty state non-repo | `DiffPanel.tsx:1864` (`!isGitRepo && !hasRepositoryChanges && !toolCallSelection`) |
| 6 | `projects.createNew` selalu `git init` | `ManagedProjectFolders.ts:446` `scaffoldRepository`, dipanggil `:498` dari `createNamedProject` |
| 7 | `ProjectService.create` tidak pernah `git init` | `ProjectService.ts:630` (jalur `projects.mutate project.create`) |
| 8 | Enrichment folder non-repo → `repositoryIdentity = null` | `ProjectEnrichmentService.ts:91-135`: cache/resolver hanya menyimpan identitas dari `RepositoryIdentityResolver.resolve(workspaceRoot)`; resolver memerlukan remote git yang dikenali (`RepositoryIdentityResolver.ts`: `isRecognizedRemote`, `parseRemoteFetchUrls`) → folder polos tidak menghasilkan identitas, tidak masuk grouping repo |

## Tabel guard yang harus ditambah (work project)

| Titik | File | Guard |
| --- | --- | --- |
| create work project | `ManagedProjectFolders.ts:490-498` | `kind === 'work'` → lewati `scaffoldRepository`, mkdir + `docs/README.md` |
| launch strategy | `ThreadLaunchService.ts:1941` | `kind === 'work'` → paksa `{type:'root'}` |
| worktree base | `ThreadLaunchService.ts:467` | `kind === 'work'` → return awal |
| launch input | `ThreadLaunchService.ts:120/269` | `kind === 'work'` + strategi non-root → error |
| client launch | `commands.ts:915` | `kind === 'work'` → paksa root |
| branch toolbar | `BranchToolbar.logic.ts:86` | `projectKind === 'work'` → `false` |
| diff panel | `DiffPanel.tsx` | `kind === 'work'` → empty state work |
| dialog workspace | `ThreadWorkspaceDialog.tsx` | `kind === 'work'` → sembunyi worktree |
| draft env mode | `ChatView.logic.ts:774` | `kind === 'work'` → `local` + root |

## Keputusan D1

Terkonfirmasi **Opsi A**: work project = folder polos tanpa `git init`. Alasan dari kode:
checkpoint otomatis no-op (butuh git repository), enrichment butuh remote git yang dikenali (folder polos → `repositoryIdentity` null, tidak mengganggu grouping), dan sudah ada jalur create tanpa `git init` (`ProjectService.create`). Tidak perlu mesin kontrol versi baru di fase 1.
