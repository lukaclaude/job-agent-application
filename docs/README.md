Job Application Composer — Local, Grounded, Creative

Purpose
- Draft tailored, truthful cover letters with a local, chat‑style desktop app grounded in your canonical dataset under `library/`.
- Minimize steps: provide company, title, job description, and optional rough notes → get a strong first draft → iterate in chat → export with traceability.
- Future‑proof for resume suggestions and HTML exports without a redesign.

Core Decisions (summary)
- Default LLM: ChatGPT (tool‑calling; Gemini pluggable later).
- Shell: Tauri (lean, secure, native WebView) with React for UI.
- Strict‑but‑creative: evidence‑gated facts; creative framing and tone.
- Exports: per‑application session folder in `applications/` with Markdown draft, evidence map, retrieval log, chat transcript, and debug info.

High‑Level Architecture
- UI (Tauri + React):
  - Chat view with a small form (company, title, job description, rough draft).
  - Side evidence panel (selected bullets, achievements, phrasing cues).
  - Export button with consistent naming.
- Services:
  - Data Access: list/search/read/parse within `library/`.
  - Retrieval: analyze JD → map to umbrellas/facets/aliases → category weighting (Admin/CS, PM, Copy, UX, Strategy) → rank evidence with boosts (e.g., NNIT for Admin/CS/PM; agency creative for Copy) and project gating.
  - Composer: two‑stage flow (claims JSON → per‑claim validation → compose) with style/novelty rules → draft + `evidence_map`.
  - Angle engine: one‑sentence differentiator derived from validated AI/prototyping claims; context‑aware; evidence‑only.
  - Suggestion engine: optional one‑sentence tactic (surprising but practical), only when additive and supported by claims; intensity configurable.
  - Export/History: create session folder; write artifacts; maintain logs.
- Config: `.env` for `OPENAI_API_KEY`; provider switchable later.

Flow (Minimal Steps)
1) Input company, title, JD, and optional rough notes.
2) Initialize (optional): build session memory (roles timeline, allowed tool terms, portfolio site, style pointers).
3) Generate first draft (auto‑retrieval + composition) with citations, angle (if eligible), and suggestion (optional, if additive).
4) Iterate via chat (shorter/warmer/formal, EN/DA, swap/lock evidence).
5) Export: Markdown + logs + debug.json (and later HTML on approval).

Grounding & Guardrails
- Evidence‑gated claims: model must cite bullet/achievement IDs and sources.
- Style: apply `writing/style.yaml` (tone, structure, Danish dash in DA).
- Novelty: rephrase over reuse; allow verbatim only for taglines/quotes.
- Safety: flag unsupported metrics/assertions for user confirmation.

Outputs & Naming
- Session folder: `applications/<title>-<company>-<YYYY-MM-DD>/`
  - `jd.txt`, `notes.md`
  - `title-company-cover-letter-luka_claudewitz-<HHMM>.md`
  - `evidence_map.json`
  - `retrieval_log.json`
  - `chat.jsonl`
  - `debug.json`

Extensibility
- Tabs/Views: add Resume and HTML Export tabs without changing core services.
- Shared retrieval/composer services across features for consistency.

Repo Layout (app layer)
- `docs/` — plans, decisions, worklog, changelog, integration notes.
- `applications/` — per‑application session outputs.
- `app/` — Tauri + React code (added in the next step).
- `library/` — canonical dataset (existing; read‑only for the app).

See also
- `docs/IMPLEMENTATION_PLAN.md` — milestones and acceptance criteria.
- `docs/DECISIONS.md` — architecture and product decisions.
- `docs/EXPORTS.md` — export formats and naming.
- `docs/LLM_INTEGRATION.md` — tools, prompts, and guardrails.
- `docs/WORKLOG.md` — progress tracker.
- `docs/CHANGELOG.md` — app‑level change history.
