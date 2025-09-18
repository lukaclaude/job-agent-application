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

010 — Two‑Stage Composition + Validator
- Status: Decided
- Claims JSON → per‑claim validation (tense, tool provenance) → compose strictly from validated claims. Present tense only if referenced role is current. Training must be phrased as training/familiarity.

011 — Initialize (Session Memory)
- Status: Decided
- One‑click priming builds roles timeline (with is_current), allowed work tool terms, skills snapshot, and style prefs; reused across claims/compose.

012 — Model Selection + Logging
- Status: Decided
- Default `gpt-5` with automatic fallback to `gpt-4o`. UI shows actual model; `debug.json` records `{claims, compose}` models used.

013 — Copywriter Bias
- Status: Decided
- When JD signals copy/brand/story/campaign/tone‑of‑voice/creative, prefer at least one agency creative proof (Nord DDB, Pong) and boost creative portfolio projects.

014 — Portfolio Links
- Status: Decided
- No in‑paragraph URLs. Add a single site line under the signature if a portfolio site is present (e.g., www.lukalike.com). If the JD explicitly requests a portfolio/work samples/showreel, include a brief in‑body textual mention (no URL) and still add the site under the signature.

015 — Angle + Suggestion
- Status: Decided
- Angle bridge: one sentence derived from validated AI/prototyping claims; context‑aware (copy/PM/UX/strategy/ops).
- Suggestion line: optional, GPT‑5–generated one‑liner (contextualized to JD + validated claims + persona), gated by a validator (language match, overlap, length). Omit if not additive.

016 — Suggest Plan (Pre‑compose)
- Status: Decided
- A separate LLM step with tool‑calling that browses the local `library/` and proposes a short, plain‑text plan (focus points, suggested evidence, optional differentiator, cautions). Plan tone: Minimal/Guided/Expressive (Settings). Plan is advisory; it does not relax guardrails.
- Motivation‑first: Bullet #1 reflects Notes motivation/angle.
- Finalization nudges: aim for 6–10 concise bullets; never fabricate; one retry if underfilled; accept fewer when appropriate; normalize markers and remove near‑duplicates.

017 — Evidence Filter (Manual Control)
- Status: Decided
- User can constrain allowed evidence via a filter panel with Suggested (JD‑retrieved subset) and All (full library) tabs, plus skills (training/familiarity). “Show selected only” summarizes the union across tabs. Composition uses only the filtered set.

018 — Innovation Gating (Strict)
- Status: Decided
- Use whole‑word `AI`/`LLM` and exact innovation terms to prevent false positives (e.g., “retail” no longer triggers AI). Allow operational projects (e.g., HOA responder) for Admin/CS.

019 — Portfolio Footer Variant
- Status: Decided
- If a project claim is used, footer is “Please see more selected work at www.lukalike.com”; otherwise, plain “www.lukalike.com”. Never “Portfolio available upon request”.

020 — Refine Draft (Rewrite with Defaults)
- Status: Decided
- User instruction is applied fully; defaults to retain important narrative details and claims. JD is provided for language/terminology. No new facts/orgs/tools/metrics beyond the draft unless explicitly requested.

021 — Lukafy (Style‑Only Polish)
- Status: Decided
- Source of truth: `library/writing/lukafy.yaml` with semantic/rhetorical style dimensions (no fixed phrases). Observations text is not passed at runtime; it informs lukafy.yaml offline.
- Controls: micro‑flourish (at most one line; off by default), merge similar paragraphs (on by default; max_merges=1).
- Guards: no new facts/orgs/tools/metrics; evidence_map unchanged; JD language only; preserve portfolio/signature and document order.

022 — Asset Copy Strategy (HTML Export)
- Status: Decided
- Rationale: For employer‑facing HTML exports, copy only the chosen template variant’s assets into the session export folder instead of inlining. This preserves template fidelity (including fonts fallbacks and images) and keeps outputs portable without external dependencies. Paths in the rendered HTML are rewritten from `../assets/...` to `assets/...` to match the export layout. Space/case in `CV files/` is preserved per variant.

023 — Employer Filename Convention (HTML Export)
- Status: Decided
- Rule: `<Role> - <Company> - <DocType> - Luka Claudewitz.html` (no template variant suffix). DocType mapping: EN cover letter → “Cover Letter”; DA cover letter → “Ansøgning”; EN resume → “Resume”; DA resume → “CV”. Overwrites prompt for confirmation when the same name exists.

024 — Markdown Rendering for Letter Body
- Status: Decided
- Rationale: Compose yields Markdown; exports render it to sanitized HTML for `LETTER_BODY` to preserve headings/lists and improve readability. Portfolio/footer policy is enforced during rendering (no in‑paragraph URLs; footer normalization; in‑body textual portfolio mention only when JD explicitly requests it).

025 — Resume Export Strategy
- Status: Decided
- Rationale: Build resume strictly from `library/` while lightly tailoring Summary and phrasing using the current cover‑letter angle and validated claims, without introducing new facts. Export as HTML using the existing template suites (Traditional/Modern) with asset copy strategy.

026 — Angle‑Aware Summary (Length‑Bound)
- Status: Decided
- Rule: Generate a two‑paragraph summary (2–3 sentences each) matching the length/shape of the template examples, broad in scope and subtly aligned with the active cover‑letter’s angle. Enforce novelty vs cover‑letter phrasing and forbid new facts.

027 — Strengths Icon Mapping
- Status: Decided
- Icons remain fixed (i‑puzzle, i‑ai, i‑heart). The associated copy is tailored within the icon’s theme only (structure/delivery; applied AI/automation; human‑centered clarity). No off‑theme text.

028 — Experience Micro‑Rewrites
- Status: Decided
- Rule: Allow small, style‑only rewrites to the experience one‑liners (≤ ~20% delta), preserving meaning and facts; fallback to original text if checks fail. No new tools, responsibilities, or metrics.

029 — Resume Export Gating
- Status: Decided
- Rule: Show the Resume HTML export only after a cover‑letter draft exists in the session so the angle and validated claims can guide summary/phrasing.
