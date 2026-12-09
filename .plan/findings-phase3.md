# Fase 3 findings — research tools (T3.01)

## Yang sudah ada

- **Browser automation `preview_*`** (`apps/server/src/mcp/toolkits/preview/`):
  `preview_open/navigate/snapshot/act/evaluate/wait_for/resize/...` lewat
  `PreviewAutomationBroker`. Agent bisa membaca halaman web apa pun (snapshot accessibility
  tree / `preview_evaluate`), tetapi deskripsi tool secara eksplisit membatasi: "Use it only
  when the current request asks for browser work... Never use it unasked". Jadi ini jalur berat
  untuk kerja browser sungguhan, bukan jalur riset ringan.
- **`tool_search`** (`toolkits/toolSearch/`): meta-tool untuk menemukan tool T3 lain.
- **`html_preview`/`html_render`** (`toolkits/html/`): menampilkan artefak HTML ke user.
- **Tool bawaan provider**: Claude Code punya WebFetch/WebSearch sendiri, Codex punya web
  search — tetapi itu melekat pada harness provider CLI, tidak tersedia seragam di semua
  provider (mis. OpenCode), dan bukan bagian dari MCP T3.
- **`DocumentText`** (`apps/server/src/provider/DocumentText.ts`): ekstraksi teks dari file
  lokal (lampiran PDF/dokumen) — bukan fetch URL.

## Yang kurang untuk work mode

- Tidak ada **`web_fetch`** (URL → teks terbaca) sebagai service method + MCP tool. Persona
  research/writer di work project harus memakai browser penuh (`preview_*`) yang berat dan
  secara deskripsitool dilarang dipakai tanpa diminta, atau bergantung pada tool bawaan
  provider yang tidak seragam.
- Tidak ada `web_search` — di luar cakupan T3: search engine butuh API key/penyedia eksternal;
  agent tetap bisa memakai tool bawaan provider atau membuka halaman hasil pencarian via
  `web_fetch`/`preview_*`.

## Keputusan T3.02

Tambah service `WebFetchService` (Effect service, `HttpClient`, timeout + cap ukuran,
strip HTML → teks, blokir host privat/loopback literal) dan expose sebagai MCP tool
`web_fetch` (readonly, open-world) mengikuti pola toolkit yang ada. Deskripsi tool baru
memengaruhi teks yang dilihat model, jadi eval `mcp-tool-use` relevan — tetapi tidak bisa
dijalankan tanpa API key (lihat findings-phase2.md, pola yang sama dengan T2.10/T3.05).

## T3.05 evals

- `thread-titles` dan `mcp-tool-use` dijalankan di T3.05; keduanya butuh API key di `.env`
  root. Dicatat di bagian ini saat T3.05 dikerjakan.
