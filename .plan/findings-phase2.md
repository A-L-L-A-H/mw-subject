# Fase 2 findings — evals (T2.10)

## T2.10 evals/mcp-tool-use — BLOCKED (apiKey)

- Tidak ada `.env` di root repo dan `ANTHROPIC_API_KEY`/`OPENAI_API_KEY` tidak ter-set di
  lingkungan ini. `evals/mcp-tool-use/README.md` mensyaratkan `ANTHROPIC_API_KEY` di `.env`
  root (untuk model Claude + shell simulator Haiku), jadi eval tidak bisa dijalankan di sini.
- Perubahan Fase 2 tidak mengubah teks MCP mana pun: tidak ada tool MCP baru/diubah, tidak ada
  perubahan deskripsi tool. Yang berubah adalah RPC WS client-facing
  (`projects.listWorkArtifactSnapshots`/`projects.getWorkArtifactSnapshot`), service snapshot
  server, dan UI web.
- Yang sudah terverifikasi sebagai pengganti parsial:
  - `agentContextBudget` (ukuran daftar tool MCP) diperbarui + test lolos di T1.55.
  - Browser test editor (T2.09) dan unit test snapshot service (T2.08) hijau.

Untuk menjalankan nanti: taruh `ANTHROPIC_API_KEY` di `.env` root, lalu dari `evals/` jalankan
`pnpm mcp-tool-use --out runs/phase2`.
