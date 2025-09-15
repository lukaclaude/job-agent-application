Implementation Plan (Tauri + React, ChatGPT default)

Phase 0 — Foundation (You are here)
- Create documentation (overview, plan, decisions, exports, integration, worklog, changelog).
- Confirm inputs: company, title, JD, rough draft; strictness default; naming scheme; history path.

Phase 1 — App Bootstrap
- Scaffold Tauri + React app in `app/` with basic windows and routing.
- Add Settings (API key, strictness toggle, language auto‑detect override).
- Acceptance: App opens; can save settings locally; empty chat UI renders.

Phase 2 — Data Access Tools
- Implement Tauri commands (backend) for:
  - `listFiles` (scoped to `library/`)
  - `search` (query across YAML/text; return ranked paths + line hits)
  - `readFile` (with chunking ranges)
  - `parseYaml` (return selected keys/paths)
- Acceptance: Manual test from UI console panel; returns expected data.

Phase 3 — Retrieval Engine
- JD parsing → extract umbrellas/facets/aliases and keywords.
- Hybrid retrieval: structured filters + semantic ranking (local heuristics first; embeddings optional later).
- Deduplicate and score evidence (experience bullets, achievements, phrasing cues).
- Acceptance: Given a JD, engine returns a candidate evidence set with scores and reasons.

Phase 4 — Composer (LLM + Guardrails)
- System prompt applying `writing/style.yaml` + novelty rules.
- Tool‑calling policy: always fetch needed files; cite bullet/achievement IDs.
- Generate `cover_letter.md` + `evidence_map.json`; warn on unsupported claims.
- Acceptance: Deterministic smoke test (seeded) yields a coherent, cited draft.

Phase 5 — Chat UI & Evidence Panel
- Chat input and message stream; first message form with 4 fields.
- Side panel to view/lock/unlock evidence; quick transforms (shorter/warmer/formal, EN/DA, swap one proof).
- Acceptance: End‑to‑end manual flow from inputs → draft → refinement.

Phase 6 — Export & History
- Create session folder with naming scheme; write Markdown + logs + transcript.
- Acceptance: Correct file names and structure; openable in editor.

HTML Export (Cover Letter)
- Add export service to render an employer‑facing HTML cover letter from the composed draft and identity/contact data.
  - Copy variant assets: copy `templates/<variant>/assets/` to `applications/<session>/export/cover-letter/assets/`.
  - Render template: load `templates/<variant>/cover_letter/template.html`; replace placeholders from a small JSON built from session state (language, name, contact, tagline, location, letter_body).
  - Letter body: convert composed Markdown → sanitized HTML for `{{LETTER_BODY}}`; enforce portfolio footer policy.
  - Path rewrite: change `../assets/...` → `assets/...` in the exported HTML.
  - Trace: save the exact JSON used as `data.cover_letter.<lang>.json` next to the HTML (optional, for transparency).
  - Naming: `<Role> - <Company> - <DocType> - Luka Claudewitz.html` (per decisions).
- UI: add “Export HTML” button with modal options (Template: Modern/Traditional; Language: Auto/EN/DA; Open after export). Keep existing “Export Draft” and “Export Inputs” unchanged.
- Acceptance: Opening the exported HTML renders correctly with styles and images; correct DocType label per language; no broken links; portfolio policy intact; assets present in `assets/`.

HTML Export (Resume)
- Scope: Export employer‑facing resumes using the same template suites (Traditional, then Modern), guided by the current cover‑letter’s angle.
  - Gating: Show the Resume export only if a cover‑letter draft exists in the session.
  - Data mapping: Build JSON from `library/` (identity/contact/headshot, experience, education, skills) and the session (angle/categorization) to populate placeholders.
  - Summary: Two short paragraphs (2–3 sentences each), broad + angle‑aware, novelty vs cover‑letter phrasing; fully editable in the modal.
  - Strengths: Fixed icons; copy within icon themes; concise title+sentence; editable toggle.
  - Experience: Use one‑liners from `library/experience/*.yaml` with small style‑only rewrites; fallback to originals if checks fail.
  - Technical skills (Modern): Keep curated categories/meters stable by default; optional edit.
  - Assets: Copy `templates/<variant>/assets/` to `applications/<session>/export/resume/assets/`; rewrite template paths to `assets/...` if needed.
  - Headshot: Traditional uses `{{HEADSHOT}}`; Modern references a fixed asset path under `assets/CV files/...`.
  - Naming: `<Role> - <Company> - Resume|CV - Luka Claudewitz.html` (EN=Resume; DA=CV).
- Acceptance: Placeholders fully resolved, assets load, lengths match template expectations, and output is angle‑aware but general.

Phase 7 — Quality & UX Polish
- Loading states, error handling, network failures, retry.
- Optional: redact PII in logs; copy‑to‑clipboard; markdown preview.
- Add visible busy states (spinners) for Suggest Plan, Generate Draft, Sanitize, Refine, Generate Summary, and Export.
- Add “Open in Finder” action after exports to quickly reveal output folder.
 - Settings: add toggle for "Suggest Plan — strict browsing" to force tool usage on the first run (default: off). Current behavior retries strict only if tools weren’t used.
 - Debug parity: extend `resume_debug.json` with `skills.generated_raw`, `skills.final_used`, `strengths.generated_raw`, `strengths.final_used`.
 - Theme groundwork: audit CSS variables in both template suites to ensure all colors are driven by variables (no hard‑coded hex left where theme should apply).

Phase 8 — Optional Enhancements (post‑MVP)
- HTML export tab using templates (cover letter, then resume).
- Resume suggestions (role ordering, bullet selection, diff view).
- Provider switch: Gemini; embedding index; local model fallback.
 - History tab: surface past sessions from `applications/` with quick open of exported HTML and the ability to reload export settings for minor edits and re‑export.
 - User‑centric emphasis: add optional prompt/template cues that keep outputs framed around end‑user experience and outcomes.
  - Cover‑letter opener diversity: refresh `library/writing/style.yaml` opener exemplars and/or add prompt nudges to encourage varied hooks.
  - Suggestion bias tuning: reduce A/B‑testing example reliance in `composeSystemPrompt`; extend tactic library in `app/src/services/suggest.ts` to include more context‑appropriate ideas.
  - Resume data snapshot: emit `data.resume.<lang>.json` alongside `resume_debug.json` to support History reload and reproducible rendering.
  - PDF export: integrate a reliable print‑to‑PDF path (Tauri/WebView print or headless browser) with A4 fidelity; keep HTML export for manual adjustments.
  - Global Theme Customization (colors):
    - Settings UI: add an "Export Theme" section with prebuilt palettes and custom HEX inputs.
    - Persisted theme applies to both Cover Letter and Resume exports (Modern and Traditional).
    - Export implementation: inject a small `<style>` override in rendered HTML mapping chosen theme to template variables.
    - Variable mapping:
      - Modern: map primary/accent/body text → `--primary-color`, `--accent-color`, `--body-text-color`.
      - Traditional: map primary/accent → `--blue`, `--blue-darker` (computed shade), `--accent`, and derive `--main-title`/sidebar vars accordingly.
    - Acceptance: Changing theme in Settings updates both templates consistently without per‑export edits.

Non‑Goals (for MVP)
- Full resume builder UI.
- Complex embedding infra; server components.

Acceptance Criteria (MVP)
- Generates a grounded cover letter draft from inputs with citations.
- Enforces novelty and style rules; no fabrication of facts.
- Exports with correct naming and complete logs.
- Chat loop supports iterative refinement and quick transforms.
