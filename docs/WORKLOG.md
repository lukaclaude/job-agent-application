Worklog (status tracker)

Legend: [ ] pending, [~] in progress, [x] done

2025-09-11
- [x] Create documentation scaffold (overview, plan, decisions, exports, LLM integration)
- [x] Add history folder stub (`applications/`)
- [x] Confirm UI framework details and proceed to app scaffolding (Tauri + React)
- [x] Scaffold Tauri app in `app/` with settings page and empty chat
- [x] Implement data access tools (list/search/read/parse) — Tauri commands scaffolded
- [ ] Implement retrieval engine (JD → evidence set)
- [ ] Implement composer (LLM prompt + guardrails)
- [ ] Wire chat UI and evidence panel; first draft flow
- [ ] Export artifacts with correct naming
- [ ] Review UX and error handling; polish
  - Fix build: add Tauri build script to resolve OUT_DIR (done)
  - Add Initialize (session memory) and per‑claim tense/tool validation (done)
  - Add Sanitize Draft button (manual post‑pass) (done)
  - Add model selector (default gpt‑5) with fallback to gpt‑4o and logging (done)
  - Robust JSON parsing for claims/compose (handles code fences) (done)
  - Agency weighting for copywriter JDs and require at least one agency proof when available (done)
  - Portfolio linking policy implemented in composer (done)

2025-09-12
- [x] Add audio_editing_production skill (training/familiarity) under skills
- [x] Retrieval category weighting (Admin/CS, PM, Copy, UX, Strategy)
- [x] Admin/CS: NNIT/ADmire boosts; creative/tech projects gated unless JD invites innovation
- [x] PM: NNIT boost; stakeholder/delivery small boost
- [x] Suggestion engine with tactic library; intensity setting (Off/Subtle/Auto/Bold)
- [x] Portfolio policy: no in‑paragraph URLs; add site under signature; in‑body mention only if JD requests portfolio
- [x] Docs updated (README, LLM_INTEGRATION, DECISIONS, EXPORTS, RUNNING)
 - [x] Strict innovation detection (whole‑word AI/LLM; exact innovation terms); prevent "retail" false positives
 - [x] Admin/CS allowlist for operational projects (e.g., HOA responder)
 - [x] Minor JD stopword filtering to reduce generic overlap
 - [x] Suggest Plan feature (tool‑browsing; Plan tone setting); plan logged
 - [x] Evidence Filter (Suggested vs All tabs, Skills, Show selected only, selection sync)
 - [x] Reset Session (full clear with confirmation panel)
 - [x] Refine Draft (minimal edits, preserves validated claims and footer)
 - [x] Portfolio footer variant: "selected work" when projects are cited; otherwise plain site; sanitizer removes bad variants
 - [x] Dark‑themed filter UI and chat bubbles (green user, dark assistant)

Next (pending)
- [ ] Persona/Observations: reflected via `library/writing/lukafy.yaml` (semantic style dimensions). Observations text informs lukafy.yaml offline and is not passed at runtime.

2025-09-14
- [x] Decide HTML export asset strategy (copy variant assets; path rewrite)
- [x] Define employer‑facing filename convention per language and doc type
- [x] Document cover letter HTML export (plan, exports layout, running) without code changes
- [x] Implement Export HTML button + modal (template, language, open)
- [x] Implement `exportHtmlCoverLetter` service (render, copy assets, sanitize, write)
- [x] Document resume HTML export plan (angle‑aware summary, strengths icon mapping, experience micro‑rewrites, gating on cover‑letter)
- [x] Implement Resume HTML export (Traditional + Modern)
- [x] Modern template polish: fix headshot path case; remove hexagon mask; correct strengths spacing
- [x] Resume UX: add "Generate Summary" button and spinners for long‑running actions
- [x] Leak‑guard tuning for experience lines to reduce false fallbacks
- [x] Leak‑guard tuning for resume Skills/Strengths: allow small paraphrases; add safe lexicon; add raw vs final entries to resume_debug.json
- [x] Claims prompt: add guidance for first‑person‑friendly phrasing; forbid introducing unsupported tools/metrics/employers
- [x] Cover‑letter opener: shift to intelligent, purpose‑driven rubric (EN/DA) and human tone; avoid "Reading this job description…" pattern

Next (pending)
- [ ] History tab: read `applications/` to browse/export past sessions; quick re‑open exported HTML; reload export settings for minor edits and re‑export
- [ ] Optional: write `data.resume.<lang>.json` alongside `resume_debug.json` for parity with cover letters
- [ ] Future emphasis: consider lightweight “user‑centric” cues in prompts/templates to reinforce focus on end‑user experience (without altering facts)
- [ ] Cover‑letter opener diversity: revise `library/writing/style.yaml` opener exemplars to avoid repetitive first sentences; add guardrails in `composeSystemPrompt` if needed
- [ ] Reduce A/B‑testing bias: adjust “Optional differentiator” example in `composeSystemPrompt`; expand tactics in `app/src/services/suggest.ts` beyond A/B; keep existing A/B filters
- [ ] Theme customization: global color theme in Settings (prebuilt + custom HEX), applied to both Modern/Traditional cover letters and resumes via CSS variable overrides; audit CSS for hard‑coded colors.
- [ ] PDF export: add optional PDF output alongside HTML with A4 fidelity; keep HTML for manual adjustment.
- [ ] Settings toggle: "Suggest Plan – strict browsing" to force strict tool usage on first run (current behavior retries strict only when tools are not used)
- [ ] Strengths editor: quick UI in Resume modal to tweak entries (icon/title/description/order) with Reset
- [ ] Suggestion library review: reduce or rephrase forced tactics (e.g., “pressure‑test voice by simulating specialist vs executive readers”) and A/B testing bias; ensure Danish variants sound natural


2025-09-18
- [x] Suggest Plan refinements: motivation‑first bullet; finalization nudge (6–10; no fabrication; one retry); bullet normalization/de‑dup; DA/EN fidelity
- [x] Contextual Suggestion: GPT‑5 generated with validator; omit if not additive; replaced static tactics
- [x] Danish parity: validator includes JD tokens; increased DA tolerance; 2‑project retrieval for AI‑leaning JDs
- [x] Refine rewrite: JD‑aware; defaults retain details; no new facts beyond draft; backend proxy fallback; empty‑instruction disabled; no‑change feedback
- [x] Lukafy: style‑only polish via `library/writing/lukafy.yaml` (semantic style dimensions); modal with goals + toggles (micro‑flourish, merge paragraphs); version cycling; output‑archive writes; Undo/Redo in editor
- [x] Progress banner across Plan/Draft/Summary/Resume export; Export Resume digest modal; toolbar groups with icons
