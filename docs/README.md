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
  - Suggestion engine: optional, context‑aware one‑liner (JD + validated claims + persona) with a validator; omitted if not additive.
  - Export/History: create session folder; write artifacts; maintain logs.
- Config: `.env` for `OPENAI_API_KEY`; provider switchable later.

Flow (Minimal Steps)
1) Input company, title, JD, and optional rough notes.
2) Initialize (optional): build session memory (roles timeline, allowed tool terms, portfolio site, style pointers).
3) Suggest Plan (optional, recommended): model browses your local `library/` via tools and inserts a short plan into Notes (focus points, suggested evidence, optional differentiator, cautions). Plan tone: Minimal/Guided/Expressive (Settings).
4) Evidence Filter (optional): pick exactly which bullets/projects/achievements/skills to allow (Suggested vs All tabs). “Show selected only” gives a quick overview across both tabs.
5) Generate Draft: two‑stage claims→compose, strictly from your allowed evidence; angle/suggestion only if additive. A progress banner shows current stage.
6) Lukafy (optional): style‑only polish (DA/EN) that preserves content/citations, can merge closely related paragraphs for cohesion, and adds at most one micro‑flourish (toggle). Modal shows Original/Polished and controls; version cycling lets you step through variants; Accept updates the editor and saves to output‑archive.
7) Refine Draft (optional): “do what I ask” rewrite with JD reference; by default retains important details; no new facts/orgs/tools/metrics beyond the draft unless you explicitly ask.
8) Export: Markdown + logs + debug.json; HTML exports for cover letter and resume.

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
  - Plan step: retrieval_log includes a `plan` step and tool calls; debug.json includes the plan text and model.
 - Optional HTML export (cover letter):
   - `export/cover-letter/assets/` (copied from chosen template variant)
   - `<Role> - <Company> - <DocType> - Luka Claudewitz.html` (employer‑facing)
  - Optional HTML export (resume):
    - `export/resume/assets/` (copied from chosen template variant)
    - `<Role> - <Company> - Resume|CV - Luka Claudewitz.html` (EN=Resume; DA=CV)

Extensibility
- Tabs/Views: add Resume and HTML Export tabs without changing core services.
- Shared retrieval/composer services across features for consistency.

Roadmap (handoff-ready)
- Resume data snapshot: emit `data.resume.<lang>.json` alongside `resume_debug.json` for reproducible renders and History support.
- PDF export: integrate print‑to‑PDF for cover letters and resumes (keep HTML for manual tweaks); ensure A4 fidelity and font embedding.
- Strengths editor: quick controls in the Resume modal to tweak icon/title/description and order.
- Open in Finder: button to reveal the export folder after export.
- History tab: list sessions from `applications/`, open exported HTML, and reload export settings for minor edits and re‑export (backed by `data.resume.*.json` and an `export.*.args.json` snapshot).
- Voice & tactics tuning: diversify cover‑letter openers (style.yaml) and reduce A/B‑testing bias (prompts.ts Suggestion example, suggest.ts tactics).
 - Theme customization: global color theme in Settings (prebuilt palettes + custom HEX) applied consistently across Modern/Traditional templates via CSS variable overrides.

Repo Layout (app layer)
- `docs/` — plans, decisions, worklog, changelog, integration notes.
- `applications/` — per‑application session outputs.
- `app/` — Tauri + React code (added in the next step).
- `library/` — canonical dataset (existing; read‑only for the app).

Key Features (current)
- Suggest Plan: one‑click brainstorming that browses your local data and populates Notes. Plan tone configurable (Settings).
- Evidence Filter: manual control of allowed evidence (Suggested vs All) + Skills (as training/familiarity). “Show selected only” summarizes across tabs.
- Reset Session: clears inputs, memory, draft, logs, and filter state.
- Refine Draft: one‑line instruction to apply minimal edits while preserving validated claims and footer policy.

Portfolio Footer (policy)
- If a project claim is used, footer becomes: “Please see more selected work at www.lukalike.com”. Otherwise: “www.lukalike.com”. Never “Portfolio available upon request”. No in‑paragraph URLs.

See also
- `docs/IMPLEMENTATION_PLAN.md` — milestones and acceptance criteria.
- `docs/DECISIONS.md` — architecture and product decisions.
- `docs/EXPORTS.md` — export formats and naming.
- `docs/LLM_INTEGRATION.md` — tools, prompts, and guardrails.
- `docs/WORKLOG.md` — progress tracker.
- `docs/CHANGELOG.md` — app‑level change history.
