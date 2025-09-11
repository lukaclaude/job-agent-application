Decisions (keep updated)

001 — Default LLM: ChatGPT
- Status: Decided
- Rationale: Reliable tool‑calling; strong reasoning; existing subscription; easy to plug Gemini later for HTML tasks.

002 — Shell: Tauri (Desktop App)
- Status: Decided
- Rationale: Lean, secure, native WebView; good FS sandboxing to `library/` and `applications/`; fits local/private workflow.

003 — UI Framework: React
- Status: Decided
- Rationale: Large ecosystem; easy to extend with tabs, editors, and component libraries; maintainable over time.

004 — Strictness Default: Grounded but Creative
- Status: Decided
- Rationale: No fabricated achievements/skills; model must cite evidence; still free to angle tone and structure to the JD.

005 — Inputs (First Message)
- Status: Decided
- Fields: `company`, `title`, `job_description`, `notes` (aka rough draft/thoughts).

006 — Language Handling
- Status: Decided
- Approach: Auto‑detect EN/DA from JD; manual override in UI.

007 — Exports & Naming
- Status: Decided
- Session folder: `applications/<title>-<company>-<YYYY-MM-DD>/`
- Files: `jd.txt`, `notes.md`, `title-company-cover-letter-luka_claudewitz.md`, `evidence_map.json`, `retrieval_log.json`, `chat.jsonl`.

008 — Data Access Scope
- Status: Decided
- Scope: Read‑only access to `library/` and write access to `applications/`.

009 — Extensibility Strategy
- Status: Decided
- Add features as new tabs/views (e.g., Resume, HTML Export) sharing retrieval/composer services.

