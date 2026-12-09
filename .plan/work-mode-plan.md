# Plan Detail: Work Mode (non-coding) untuk T3 Code

Status: draft v3 (final) · 2026-12-09 · Repo: `mw-subject` (pingdotgg/t3code)
Wajib baca sebelum eksekusi: `AGENTS.md`, `docs/internals/00_glossary.md`, `docs/internals/01_architecture.md`, `docs/internals/15_testing.md`, `docs/internals/14_i18n.md`.

> Rencana tidak di-commit ke repo (AGENTS.md → "Plans and work artifacts"). File ini di folder tersembunyi `.plan/` di root repo: `/opt/repository/mw-subject/.plan/`.
>
> **Task breakdown granular:** lihat [.plan/task.json](task.json) — 83 task atomik ber-`planRef` ke bagian plan ini, siap dieksekusi agent secara looping.

---

## 0. Ringkasan eksekutif

T3 Code **sudah setengah siap** untuk work mode. Yang belum ada hanya satu konsep eksplisit yang mengikat project + UI + agent.

### Temuan kunci (sudah diverifikasi di kode)

| # | Temuan | Bukti |
| --- | --- | --- |
| 1 | Project non-Git **sudah didukung** | `ThreadLaunchService.isNonGitProject` — `apps/server/src/orchestration-v2/ThreadLaunchService.ts:567` |
| 2 | Strategi worktree **otomatis diturunkan** ke root untuk project non-repo | `resolveClientWorkspaceStrategy` — `ThreadLaunchService.ts:1939` |
| 3 | Checkpoint **otomatis no-op** di folder non-Git (bukan error) | `captureScopeBaselineLocked` return awal — `CheckpointService.ts:502` |
| 4 | UI **sudah sembunyikan** kontrol branch saat bukan repo | `offersWorkspaceModes` — `apps/web/src/components/BranchToolbar.logic.ts:86` |
| 5 | Panel diff **sudah punya** empty state non-repo | `DiffPanel.tsx:1864` (`isGitRepo=false` → state kosong) |
| 6 | Project "No project" (scratch) **sudah jalan tanpa Git** | `ensureScratchProject` — `apps/server/src/project/ManagedProjectFolders.ts:327` |
| 7 | **Tapi** `projects.createNew` SELALU `git init` | `scaffoldRepository` — `ManagedProjectFolders.ts:446` (git init + README + icon + commit) |
| 8 | Ada jalur create project **tanpa** `git init` | `ProjectService.create` — `apps/server/src/project/ProjectService.ts:630` (hanya normalize folder) |
| 9 | Belum ada field `kind` di project ATAU thread shell | `OrchestrationProjectShell` (`orchestrationProject.ts:9`), `OrchestrationV2ThreadShell` (`orchestrationV2.ts:2603`) |
| 10 | Wire policy **eksak** — menambah field wajib update policy + test | `orchestrationV2ShellWire.test.ts:394-403` |

### Strategi (prinsip: model terkecil yang benar, jangan bikin mesin baru)

1. Tambah **`kind: "code" | "work"`** di **Project** saja (sumber kebenaran; thread derive dari project).
2. Work project = folder polos **tanpa `git init`** (pakai jalur yang sudah ada: `ProjectService.create`).
3. Sembunyikan seluruh permukaan Git/PR/diff untuk work; tampilkan **file panel**.
4. Artifact (dokumen) = **file markdown biasa** → nol RPC baru, agent bisa edit dengan tool file yang sudah ada.
5. Versioning dokumen = fitur fase 2 (opsional; checkpoint tidak jalan di non-Git).

---

## 1. Tujuan & non-goal

### Tujuan (fase 1–2)
- User membuat **work project** (folder kerja: riset, dokumen, rencana) tanpa Git.
- Thread berjalan normal dengan provider yang sama, tanpa asumsi repo.
- UI work mode: tanpa branch/worktree/PR/diff; ada panel **Workspace files** (+ dokumen di fase 2).
- **Nol regresi** pada coding mode.

### Non-goal fase awal
- Provider/adapter baru (semua adapter dipakai apa adanya; keputusan per provider cukup "not supported here").
- Multi-user real-time (guest link yang sudah ada cukup).
- Marketplace/scheduler baru (scheduled tasks sudah ada: `apps/server/src/scheduledTasks/`).
- Editor rich-text/Notion (markdown biasa dulu).

---

## 2. Peta kode lengkap (untuk eksekusi)

### 2.1 Contracts — `packages/contracts`

| Hal | Lokasi persis | Yang diubah |
| --- | --- | --- |
| `ProjectKind` (baru) | `src/project.ts` (dekat `ProjectCreatePayload:209`) | `Schema.Literals(["code","work"])` |
| `ProjectCreatePayload` | `src/project.ts:209` | + `kind?: ProjectKind` |
| `ProjectUpdatePayload` | `src/project.ts:219` | + `kind?: ProjectKind` (atau tolak ubah — lihat D2) |
| `ProjectCreateNewInput` | `src/project.ts:574` | + `kind?: ProjectKind` |
| `OrchestrationProjectShell` | `src/orchestrationProject.ts:9` | + `kind?: ProjectKind` (opsional, decode default `"code"`) |
| `OrchestrationV2AppThread` | `src/orchestrationV2.ts:581` | **TIDAK diubah** (derive dari project — D2) |
| `OrchestrationV2ThreadShell` | `src/orchestrationV2.ts:2603` | **TIDAK diubah** (kind selalu dibaca dari project yang sudah ada di client) |
| `thread.create` command | `src/orchestrationV2.ts:3670` | **TIDAK diubah** |
| `OrchestrationV2ThreadLaunchInput` | `src/orchestrationV2.ts:4620` | **TIDAK diubah** (server turunkan strategy dari project kind) |
| `OrchestrationV2ThreadLaunchWorkspaceStrategy` | `src/orchestrationV2.ts:879` | **TIDAK diubah** |
| `ThreadEnvMode` | `src/environment.ts:62` (`local\|worktree`) | **TIDAK diubah** |
| `ProviderInteractionMode` | `src/providerPolicy.ts:45` (`default\|plan`) | **TIDAK diubah** |
| `PROJECT_SHELL_WIRE_POLICY` | `src/orchestrationV2ShellWire.ts` | **+ 1 entry `kind`** (wajib — test eksak) |
| `THREAD_SHELL_WIRE_POLICY` | `src/orchestrationV2ShellWire.ts` | **TIDAK diubah** (tidak ada field thread baru) |
| WS methods | `src/rpc.ts:520-547` | **TIDAK diubah** (reuse `projects.createNew` / `projects.mutate`) |

**Mengapa thread TIDAK dapat field `kind`?**
- `EnvironmentThread` (`packages/client-runtime/src/state/models.ts:39`) membawa projection; client selalu punya `projectId` → tinggal join ke `EnvironmentProject` (`models.ts:30`, extends `OrchestrationProjectShell`) untuk baca `kind`. Satu sumber kebenaran, tidak ada risiko project/thread tidak sinkron.
- **Menghemat**: tidak menyentuh `OrchestrationV2ThreadShellPatch` (`orchestrationV2.ts:2698`), `shellFromState` (`ProjectionStore.ts:2483`), `dispatchThreadCreate` (`Orchestrator.ts:4365`), event `thread.created`, dan `THREAD_SHELL_WIRE_POLICY` — semuanya wajib kalau thread shell berubah (test eksak di `orchestrationV2ShellWire.test.ts:394-403` menuntut policy == field).

### 2.2 Server — `apps/server`

| Hal | Lokasi persis | Yang diubah |
| --- | --- | --- |
| RPC `projects.createNew` | `ws.ts:3914` → `ManagedProjectFolders.createNamedProject` | Teruskan `kind`; kalau `work` **lewati `scaffoldRepository`** (`ManagedProjectFolders.ts:446-490`): cukup `mkdir` + `docs/README.md`, TANPA `git init`/commit |
| `ProjectService.create` | `project/ProjectService.ts:630` | Teruskan `kind` ke command (jalur ini memang tidak pernah `git init` — dipakai "Add project to machine") |
| `ProjectService.update` | `project/ProjectService.ts:~665` | Teruskan `kind` (atau tolak ubah — D2) |
| `projectMutationOperation` | `project/ProjectMutation.ts:8,33` | Teruskan `kind` di `project.create` / `project.update` |
| `ProjectCreateCommand` / `ProjectMetaUpdateCommand` | `orchestration-v2/ProjectCommands.ts:22,35` | + `kind?` |
| `planProjectCommand` | `ProjectCommands.ts:166` (`case "project.create"`) | Salin `kind` ke event `project.created` |
| `ProjectRow` / `ProjectDbRow` / `toShell` | `orchestration-v2/ProjectStore.ts:29-95` | + `kind` (kolom + SELECT/INSERT/UPDATE + `toShell`) |
| Event `project.created` | `ProjectStore.ts:270` | Baca `kind` dari payload |
| **Migration** | `persistence/Migrations/134_ProjectKind.ts` (nomor ikut head; sekarang s/d `133_StripStoredToolOutputImageBytes.ts`) | `ALTER TABLE projection_projects ADD COLUMN kind TEXT NOT NULL DEFAULT 'code'` (tabel di `005_Projections.ts:8`) |
| Guard launch work | `ThreadLaunchService.ts:1939` (`resolveClientWorkspaceStrategy`) | Kalau project `kind=work` → paksa `{type:"root"}` (bukan hanya saat non-repo) |
| Guard worktree | `ThreadLaunchService.ts:467` (`checkWorktreeBase`) | Return awal untuk project work (jangan pernah rencanakan worktree) |
| Thread launch input | `ThreadLaunchService.ts` (`launch`, `:120`, `:269`) | Tolak `workspaceStrategy` non-root untuk project work dengan error jelas |
| Checkpoint | `CheckpointService.ts:502` | **TIDAK diubah** (sudah no-op untuk non-repo) |
| Diff backend | (ikut checkpoint) | **TIDAK diubah** |
| Scheduled tasks | `scheduledTasks/ScheduledTaskService.ts:539` | Sudah pakai `isNonGitProject` → aman; verifikasi saja |
| MCP tools | `mcp/OrchestratorMcpService.ts:3176` | Sudah pakai `isNonGitProject` → aman; verifikasi saja |
| File RPC (artifact fase 2) | `ws.ts` (`projectsReadFile/WriteFile/SearchEntries/SearchContents`) | **TIDAK diubah** — reuse |

### 2.3 Clients

**Web — `apps/web/src`**
| File | Yang diubah |
| --- | --- |
| `components/BranchToolbar.logic.ts:86` `offersWorkspaceModes` | + input `projectKind` → `false` untuk work |
| `components/BranchToolbar.logic.ts:95` `shouldShowComposerContextStrip` | Work: tampil strip izin runtime saja, tanpa git |
| `components/ChatView.tsx:2660` (`workspaceModesOffered`) + `:4449` (props BranchToolbar) | `showGitControls`/`showBranchControls` ikut kind |
| `components/DiffPanel.tsx` | Work: sembunyikan tab diff; ganti empty state (`:1864`) jadi "Belum ada dokumen" |
| `components/chat/ThreadWorkspaceDialog.tsx` | Sembunyikan pilihan worktree untuk work |
| `components/ChatView.logic.ts:774` (`resolveSendEnvMode`), `:776` (`resolveBackgroundDraftWorkspaceOptions`) | Work → selalu `local` + `{type:"root"}` |
| `hooks/useNewProject.ts:28` + `components/CommandPalette.tsx:716,2475` + `CommandPaletteAddProject.tsx` | Pilihan "Code project" / "Work project" saat New project |
| `components/AddProjectToMachineDialog.tsx` | Pilihan kind saat add folder existing |
| `components/settings/ProjectSettingsPanel.logic.ts` | Tampilkan kind (read-only fase 1) |
| `components/Sidebar.tsx`, `SidebarProjectFolderHeader.tsx` | Label/ikon work project |
| **Panel baru** `components/work/WorkspaceFilesPanel.tsx` | List file + buka file (lewat `projectsReadFile`) — fase 1 minimal |
| `components/ChatRightPanel.tsx` | Slot panel untuk work |

**Shared — `packages/client-runtime/src`**
| File | Yang diubah |
| --- | --- |
| `state/models.ts:30` `EnvironmentProject` | Ikut `OrchestrationProjectShell` → otomatis punya `kind` |
| `state/projects.ts:156` (pola `isScratchProject`) | + helper `isWorkProject(project)` |
| `operations/commands.ts:915` (`launchThread` → `workspaceStrategy`) | Work → paksa `{type:"root"}` (backup server-side guard) |

**Mobile Nitro — `apps/mobile-nitro/src/features`**
| File | Yang diubah |
| --- | --- |
| `newChat/NewChatProjectScreen.tsx` | Tampilkan/urutkan work project; penanda kind |
| `newChat/NewChatBranchScreen.tsx`, `NewChatRepositoriesScreen.tsx` | Skip langkah branch/repo untuk work draft |
| `newChat/NewChatScreen.tsx:144,290` (`isGitRepo`, `workspaceMode`) | Work → sembunyikan branch UI |
| `projects/AddProjectScreens.tsx`, `addProjectStack.tsx` | Pilihan kind saat add project |

**Mobile RN — `apps/mobile/src/features`**
| Folder | Yang diubah |
| --- | --- |
| `projects/`, `threads/` | Gate pilihan worktree/branch dengan kind |
| `diffs/` | Sembunyikan diff untuk work |
| `files/` | Reuse untuk panel file work |

**Desktop — `apps/desktop`** | Membungkus web; cek hanya bila ada IPC project khusus (kemungkinan nol perubahan — verifikasi).

### 2.4 Bahasa, evals, dokumen, tests

- **i18n** (wajib — AGENTS.md "Languages"): `apps/web/src/i18n/translations/{en,de,es,fr,ja,ko,pl,pt-BR,ru,sv}.json`, `apps/mobile/src/i18n/translations`, `apps/marketing/src/i18n`. Jalur: `vp run i18n:generate` lalu `vp run i18n:check`.
- **Evals** (wajib kalau teks model berubah): baca `evals/README.md` dulu. Kandidat: `evals/mcp-tool-use` (kalau tool/deskripsi berubah), `evals/thread-titles` (judul thread work). Eval berbayar → tidak jalan di CI.
- **Docs**: halaman baru `docs/user/work-mode.md` + indeks di `docs/user/README.md` (§Documentation index) + cek akurasi `docs/user/thread-sidebar.md` dan `docs/user/diffs.md`.
- **Tests** (pola `docs/internals/15_testing.md`):
  - `packages/contracts/src/orchestrationV2ShellWire.test.ts` (eksakivitas policy — otomatis menuntut entry `kind`)
  - `apps/server/.../ProjectCommands.test.ts`, `ProjectStore` tests (kind persist + default `'code'`)
  - `apps/server/.../ThreadLaunchService.test.ts` (work → strategy `root`, tolak worktree)
  - Migration test (kolom + default)
  - Web browser test (`*.browser.test.tsx`, pola `await using screen = await render(...)`): work project → branch toolbar tersembunyi
  - Mobile: `vp run mobile:behavior` / `mobile:e2e` bila menyentuh flow
  - Real app: `vp run scenarios:prove` bila menyentuh alur utama
- **Verification gate**: `vp run check:changed` sebelum push (JANGAN repo-wide `vp check`/`vp run -r test`/`typecheck`).
- **Integrated pass**: `test-t3-app` (web) dan `test-t3-mobile` (mobile, primary agent saja) — jalan sebagai user, periksa layout/ergonomi, perbaiki sampai puas.
- **PR**: hanya kalau diminta eksplisit. Conventional commit: `feat(server): ...`.

---

## 3. Keputusan desain (D1–D5)

### D1 — Work project dibuat bagaimana?

**Opsi A (REKOMENDASI): folder polos, tanpa `git init`.**
- Implementasi: `projects.createNew` dengan `kind=work` → lewati `scaffoldRepository` (`ManagedProjectFolders.ts:446`), cukup `mkdir` + `docs/README.md` (+ `assets/icon.svg` bila favicon tetap diinginkan — tanpa commit).
- Checkpoint no-op otomatis (`CheckpointService.ts:502`) → tidak ada mesin baru.
- Versioning dokumen = fase 2 (snapshot DB) — mesin kecil dan terpisah.

**Opsi B: tetap `git init`, sembunyikan UI Git.**
- Versioning gratis via checkpoint; TAPI repo tanpa remote bisa muncul di enrichment/grouping (`ProjectEnrichmentService.ts`), dan "git tersembunji" tidak unsurprising (Theo's taste).

**Keputusan: A.** Jujur & kecil. Boleh ditinjau lagi di fase 2 kalau versioning terbukti mahal.

### D2 — `kind` di project saja, atau project + thread?

**Opsi (REKOMENDASI): project saja.** Thread derive dari `project.kind` (join `projectId` → `EnvironmentProject`).

**Alternatif ditolak:**
- *Thread juga punya `kind`*: harus ubah `OrchestrationV2ThreadShell`, `OrchestrationV2ThreadShellPatch` (`orchestrationV2.ts:2698`), `OrchestrationV2AppThread`, `thread.create` command, `THREAD_SHELL_WIRE_POLICY`, `shellFromState` (`ProjectionStore.ts:2483`), `dispatchThreadCreate` (`Orchestrator.ts:4365`), event `thread.created`, plus migration payload. Risiko regresi wire jauh lebih besar untuk nilai tambah nol (satu sumber kebenaran sudah cukup).
- *Thread saja*: project settings tidak bisa gate fitur; tiap client harus join dulu.

**Sub-keputusan: `kind` boleh diubah?**
- Fase 1: **tolak** ubah `kind` di `project.meta.update` (satu arah; cegah kekacauan: repo → work berarti menyembunyikan Git yang ada).
- Kalau nanti perlu: `work → code` boleh (folder jadi repo saat user minta), `code → work` hanya dengan konfirmasi keras. (Ini juga menjawab AGENTS.md "Reverse states" — kalau diizinkan, harus ada cara melihat & membalikkan.)

### D3 — Artifact disimpan di mana?

**Opsi (REKOMENDASI fase 2): file markdown di folder project (`docs/*.md`).**
- Baca/tulis/cari lewat RPC yang sudah ada: `projects.readFile`, `projects.writeFile`, `projects.searchEntries`, `projects.searchContents` → **nol RPC baru**.
- Agent bisa edit dokumen dengan tool file yang sudah ada → otomatis dapat MCP tool + eval `mcp-tool-use` yang sudah ada.
- Task/checklist = `docs/tasks.md` format `[ ]`/`[x]` — parse di client, tulis balik sebagai file.

**Alternatif ditolak:** tabel DB murni → perlu RPC + UI editor sendiri + tool khusus untuk agent → jauh lebih besar.

### D4 — Persona/agent

- Fase 1: **tidak ada provider baru**; work thread memakai provider/model yang sama.
- Fase 3: prompt persona per project (field settings project, template research/writer/planner) + web research via MCP yang ada. **Service method, bukan inline handler** (AGENTS.md §Agents).

### D5 — Penamaan produk

"Work project" / "Work Mode" / "Desk" — menentukan copy i18n & docs. (Lihat §8.)

---

## 4. Rincian fase & task

### Fase 0 — Spike (1–2 hari) — BUKTIKAN asumsi dulu

- [ ] Create project via `projects.mutate project.create` pada folder non-Git; launch thread `workspaceStrategy:{type:"root"}`; catat error.
- [ ] Satu turn penuh dengan Claude, Codex, OpenCode di folder non-Git → catat tool mana yang error keras vs soft (git status/diff/branch kemungkinan gagal).
- [ ] Verifikasi checkpoint no-op (log `CheckpointService`) dan DiffPanel empty state.
- [ ] Verifikasi `projects.createNew` (git init) vs `projects.mutate` (tanpa init) — beda perilaku UI.
- [ ] Cek enrichment `repositoryIdentity` untuk folder non-repo (`ProjectEnrichmentService.ts:91-206`).
- Output: tabel guard + konfirmasi D1.

### Fase 1 — Mode dasar / MVP (1–2 minggu)

**Urutan eksekusi (penting — test eksakivitas menuntut urutan ini):**
1. `packages/contracts/src/project.ts` → `ProjectKind` + 3 payload field.
2. `packages/contracts/src/orchestrationProject.ts` → `kind?` di shell.
3. `packages/contracts/src/orchestrationV2ShellWire.ts` → entry `kind` di `PROJECT_SHELL_WIRE_POLICY`.
4. `vp test run packages/contracts/src/orchestrationV2ShellWire.test.ts` → sampai lolos.
5. Migration `134_ProjectKind.ts`.
6. `ProjectCommands.ts` → `ProjectStore.ts` → `ProjectService.ts` → `ProjectMutation.ts` → `ManagedProjectFolders.ts` → `ws.ts`.
7. `ThreadLaunchService.ts` guards (work → `root`, tolak worktree).
8. `packages/client-runtime` (`isWorkProject` + `launchThread` paksa root).
9. Web: `BranchToolbar.logic.ts` → `ChatView.tsx` → `DiffPanel.tsx` → `ThreadWorkspaceDialog.tsx` → `ChatView.logic.ts` → create-project flow → panel file baru.
10. Mobile Nitro → Mobile RN.
11. i18n generate/check → docs → tests → `vp run check:changed` → pass `test-t3-app` (+ `test-t3-mobile` bila mobile berubah).

**Checklist task:**
- [ ] Contracts (3 file, lihat urutan 1–3)
- [ ] Migration + ProjectStore/Commands/Service/Mutation/ManagedFolders/ws (urutan 5–6)
- [ ] Guards launch (urutan 7)
- [ ] Client-runtime (urutan 8)
- [ ] Web UI (urutan 9) — termasuk **panel Workspace files baru**
- [ ] Mobile Nitro + RN (urutan 10)
- [ ] i18n 10 bahasa + mobile (urutan 11)
- [ ] Docs: `docs/user/work-mode.md` + indeks
- [ ] Tests: contracts, server, migration, browser
- [ ] `vp run check:changed` + pass client nyata

**DoD fase 1:** buat work project → thread jalan → agent baca/tulis file → nol error Git → UI tanpa branch/PR/diff → coding mode tidak berubah → i18n check hijau.

### Fase 2 — Artefak: dokumen & checklist (2–4 minggu)

- [ ] Konvensi `docs/*.md` (+ `docs/README.md` pembuka).
- [ ] Panel **Dokumen** di `ChatRightPanel`: list via `projects.searchEntries`, editor via `readFile`/`writeFile` (guard overwrite).
- [ ] Checklist `docs/tasks.md` (`[ ]`/`[x]`) — parse client-side.
- [ ] Versioning: snapshot per turn (tabel baru `135_...`) — atau tinjau D1-B.
- [ ] UI history/restore.
- [ ] Verifikasi agent bisa edit dokumen (MCP tool sudah ada) → jalankan `evals/mcp-tool-use`.
- [ ] Tests: snapshot/restore, migration, browser test editor.

### Fase 3 — Work tools & integrasi (2–3 minggu)

- [ ] Web research (search/fetch) via MCP yang ada — keputusan per adapter.
- [ ] Persona/template project (research/writer/planner) — settings project.
- [ ] Scheduled tasks UI untuk work (`ScheduledTaskService` sudah ada; UI: `settings/ScheduledTasksSettings.tsx`).
- [ ] MCP preset kalender/email/notes (opsional).
- [ ] Evals: `mcp-tool-use` + `thread-titles`.

### Fase 4 — Sharing & kolaborasi (lanjut)

- [ ] Guest link untuk artifact (reuse `guestShare`), komentar, presence (hanya bila diminta).

---

## 5. Kompatibilitas & migrasi (aturan keras)

1. Field baru **opsional + default `"code"`** → client/server lama tetap decode (aturan `01_architecture.md`: schema tersimpan harus ter-decode lintas upgrade).
2. Wire policy **eksak** → entry `kind` di `PROJECT_SHELL_WIRE_POLICY` wajib bersamaan dengan schema (test menolak kelalaian).
3. Migration kolom `kind DEFAULT 'code'` → data lama otomatis `code`, nol perubahan perilaku.
4. Semua guard bertanda `kind === "work"` → coding mode **identik** dengan hari ini.
5. `kind` tidak diubah di `project.meta.update` (fase 1) → tanpa konversi berisiko.

---

## 6. Risiko & mitigasi

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Lupa entry `PROJECT_SHELL_WIRE_POLICY` | Test eksakivitas gagal / wire patah | Urutan §4 langkah 3–4 (test langsung setelah contracts) |
| Provider error keras di non-Git (git tools) | Turn gagal | Fase 0 petakan; kalau perlu, sembunyikan tool git via `thread.toolOverrides` (sudah ada) |
| Regresi coding mode | 500k user | Guard ketat `kind==="work"`; default `code`; `vp run check:changed` + browser test |
| `createNamedProject` selalu git init | Work project tetap jadi repo | Lewati `scaffoldRepository` saat `kind=work` |
| Mobile tertinggal (defect paling umum di repo) | Fitur hanya web | Checklist §2.3 mobile wajib sebelum DoD; `test-t3-mobile` |
| Scope creep artifact → Notion | Fase 1 molor | Fase 1 = mode + folder; artefak = fase 2; markdown saja |
| i18n tertinggal | Copy campur bahasa | `vp run i18n:check` |
| Teks tool berubah → model berubah perilaku | Regresi agent | Baca `evals/README.md`, jalankan eval terkait |
| Work project muncul di grouping repo | UI membingungkan | Folder non-repo → `repositoryIdentity=null` (sudah); verifikasi di fase 0 |

---

## 7. Metrik sukses

- Work project non-Git: create → chat pertama < 5 detik, nol error Git.
- Coding mode: tidak ada perubahan perilaku (suite + browser test hijau).
- Work mode: 0 kontrol branch/PR/diff; file panel berfungsi; agent bisa baca/tulis file.
- Fase 2: buat dokumen → agent edit → restore snapshot bekerja.
- `vp run check:changed` hijau; `i18n:check` hijau; eval terkait tidak regres.

---

## 8. Pertanyaan terbuka (butuh keputusan Anda)

1. **D1**: folder polos (A, rekomendasi) atau git-init tersembunyi (B)?
2. Work project **wajib** folder, atau boleh thread tanpa folder (seperti scratch "No project")?
3. Lokasi artifact: `docs/` atau `.t3/work/`?
4. `kind` boleh diubah setelah create? → rekomendasi tidak (fase 1).
5. Provider wajib lulus fase 0: Claude, Codex, OpenCode — cukup?
6. Multi-user perlu di dekat awal? → rekomendasi tidak (guest link cukup).
7. **Nama produk**: "Work project" / "Work Mode" / "Desk"? (menentukan copy i18n & docs)
