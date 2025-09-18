# GPT‑5 Integration Handoff — Reliability, Parity with gpt‑4o, and Resume Export Behavior (Temporary)

This temporary document compiles what changed and why, and how GPT‑5 now mirrors the gpt‑4o workflow while retaining the gpt‑4o fallback. It is organized into sections matching where content should ultimately be merged in the permanent docs.

Do not edit existing docs yet; merge these sections later as indicated.

---

## Section A — To merge into `docs/LLM_INTEGRATION.md`

### Overview: GPT‑5 Responses vs Chat Completions
- GPT‑5 runs via the Responses API for Plan, Claims, Compose, and Resume helpers (Summary, Experience Lines, Strengths).
- Problem addressed: At medium/high reasoning effort GPT‑5 often emits only hidden "reasoning" items (no visible message) or truncates JSON. Chat Completions (gpt‑4o) always yields a message; Responses can return reasoning‑only.
- Solution: Preserve high‑effort tool loops for quality, then add a final, single no‑tools turn ("finalization nudge") that returns only visible text/JSON with a larger token cap and low/minimal reasoning. Prompts remain unchanged.

### Parameter usage and constraints
- GPT‑5 (Responses):
  - `reasoning.effort`: high/medium for tool loops; low → minimal only on the final, no‑tools turn.
  - `text.verbosity`: medium for final readability (low was too terse for Compose).
  - `max_output_tokens`: raised on finalization turns (typ. 1200–3000) to avoid truncation.
  - `tool_choice`: `"none"` on finalization (forces text message); `"auto"` during tool loops.
  - `temperature`: DO NOT send in Responses (causes 400 invalid_request_error). Keep temperature only in Chat Completions (gpt‑4o) paths.
- gpt‑4o (Chat Completions):
  - Existing prompts and routing unchanged; temperature still used. Responses‑only fields are not relevant.

### Tool schema echo (FYI)
- Responses sometimes echoes tools with optional params marked as required (e.g., `read_file.start/end` shown as required). This can reduce tool usage at medium/high effort, increasing "reasoning‑only" outcomes. Finalization mitigates by guaranteeing a visible message at the end.

### Finalization “nudge” taxonomy per step
- Plan: `plan.final.nudge`, `plan.final.fallback_low`
- Claims: `claims.response.nudge`, `claims.response.nudge.low`
- Compose: `compose.final.nudge`, `compose.final.fallback_low`, `compose.final.text`
- Resume Summary: `resume.summary.typed`, `resume.summary.nudge`, `resume.summary.nudge.low`
- Resume Experience Lines: `resume.experience.typed`, `resume.experience.nudge`, `resume.experience.nudge.low`
- Resume Strengths: `resume.strengths.typed`, `resume.strengths.nudge`, `resume.strengths.nudge.low`
- HTTP errors: `responses.http_error` (e.g., prior "temperature not supported")

### Debug capture names (for triage)
- Suggest Plan: `plan.turnN.response-*.json` traces tool turns; final text in `plan.final-*.json`; if empty, see `plan.final.nudge` / `plan.final.fallback_low`.
- Claims: `claims.response.typed/plain/simple/typed.low` trace fallback order; if parsing fails or no text, `claims.response.nudge*.json` captures the last forced array output.
- Compose: `compose.turnN.response-*.json` + `compose.final.text-*.json`; if no text, `compose.final.nudge` / `compose.final.fallback_low` show the forced JSON.
- Resume: `resume.summary.*`, `resume.experience.*`, `resume.strengths.*` follow the same pattern. Exporter writes `applications/.../export/resume/resume_debug.json` with the exact inputs used.
  - 2025‑09‑17 Updates:
    - SKILLS (GPT‑5): added no‑tools nudge to force exact bullet count; `resume.skills.nudge*` captures; `skills.generated_raw` recorded.
    - STRENGTHS: unconditional recording of `strengths.generated_raw`; if validator doesn’t run, prefer generated strengths over defaults to avoid silent reversion.

---

## Section B — To merge into `docs/DECISIONS.md`

### Decision: GPT‑5 finalization step (stability)
- Keep high/medium reasoning for tool loops; add a no‑tools finalization turn (low → minimal; larger token cap). Guarantees visible, parseable output without altering prompts; preserves gpt‑4o fallback.

### Decision: Remove `temperature` from GPT‑5 Responses
- Responses rejects `temperature` (400 invalid_request_error). Keep temperature only in gpt‑4o Chat Completions.

### Decision: Resume export parity with gpt‑4o (Traditional/Modern)
- Summary (Traditional): Two paragraphs, facts‑only, length‑bounded (target ~300, max ~360), first‑person; exemplars for voice only. Finalization ensures a reliable 2‑item JSON array.
- Experience Lines (Traditional): One line per employer, facts‑only, resume‑neutral, ~210–235 char window enforced via sentence/space boundary trimming.
  - Post‑validator:
    - Forbid refusal/generic placeholders (e.g., "No available facts to summarize.").
    - Require minimal lexical overlap with that employer’s facts (otherwise fall back to curated default).
- SKILLS (Traditional): Curated candidates → GPT‑5 paraphrases → accept unless JD‑only leak is high; else keep candidates. Acceptance threshold tuned to avoid over‑rejecting good paraphrases.
- STRENGTHS (Traditional): Three themed entries (icons fixed); single sentence each; length‑bounded. Finalization ensures GPT‑5 emits the array; defaults if parse fails or validator flags.
- Modern template: TECHNICAL SKILLS are curated from template (no LLM). Summary/Experience/Strengths behave as in Traditional.
- Export parity preserved: filenames, asset copies, headshot handling, placeholder replacement, and `resume_debug.json` unchanged.

### Decision: Acceptance thresholds and validators
- Experience:
  - Refusal/generic placeholders forbidden; minimal facts overlap required; sentence/space boundary trimming; curated fallback on violations.
- SKILLS:
  - Relaxed validator threshold (still leak‑guarded) so safe paraphrases are accepted more often.
- STRENGTHS:
  - Finalization + validator; curated fallback if generation fails.

---

## Section C — Temporary Migration Notes (New content)

### What changed (code hotspots)
- `app/src/services/llm.ts`
  - `suggestPlanWithChatGPT`: Responses tool loop; finalization nudge; `temperature` removed for Responses.
  - `buildClaimsWithChatGPT`: If parse fails or no text, finalization nudge (low → minimal; larger cap) asks for ONLY the JSON array; supports `typed/plain/simple/typed.low` fallback order; debug captures added.
  - `composeWithChatGPT`: If last tool turn returns no text, finalization nudge (low → minimal; larger cap/verbosity) returns clean JSON; debug captures added.
  - `generateResumeSummary`: Finalization nudge + debug; reliable two‑paragraph array.
  - `generateResumeExperienceLines`: Finalization nudge + debug; reliable array of `{employer,line}`.
  - `generateResumeSkills`: Paraphrase from curated candidates; extractor/validator; threshold eased to accept good paraphrases more often; still reverts to candidates if unsafe.
  - `generateResumeStrengths`: Finalization nudge + debug; validator; curated fallback if parse fails.
- `app/src/pages/Compose.tsx`
  - Trimming: enforce sentence/space boundary for 210–235 char lines (avoid mid‑word cutoffs such as "…ideati").
  - Experience validator: forbid refusal/generic placeholders; require minimal facts overlap; curated fallback on violations.
  - SKILLS validator threshold tuned to accept safe paraphrases more consistently while guarding against JD‑only leakage.
  - Resume modal and export unchanged in flow: Summary textareas updated by LLM; HTML export composes Summary/Experience/Education/Skills/Strengths and writes `resume_debug.json`.
- `app/src/services/exportHtml.ts` and `app/src-tauri/src/main.rs`
  - Export flow unchanged; writes Resume/CL HTML and optional `resume_debug.json`; Modern technical skills remain curated.

### Why GPT‑5 needed these changes (root causes)
- Reasoning‑only at medium/high: Responses can produce only hidden reasoning; without a message, parsers see "no content".
- Truncated JSON: After long reasoning, message tokens insufficient; arrays came back incomplete.
- Unsupported param: `temperature` in Responses caused 400s; removed.
- Tool schema echo: Model echo sometimes over‑constrains tools; finalization guarantees visible output despite this.

### Preserving gpt‑4o fallback
- All Chat Completions paths (4o) remain unchanged; prompts unchanged; temperatures intact; fallback remains.
- Only call sequencing and finalization were adjusted on GPT‑5 paths.

### Repro and debugging checklist
- Plan: `plan.turn*.response-*.json`; final text in `plan.final-*.json`; if empty → `plan.final.nudge` / `plan.final.fallback_low`.
- Claims: `claims.response.typed/plain/simple/typed.low`; if empty/truncated → `claims.response.nudge*`.
- Compose: `compose.turn*.response-*.json` + `compose.final.text`; if empty → `compose.final.nudge` / `compose.final.fallback_low`.
- Resume: `resume.summary.*`, `resume.experience.*`, `resume.strengths.*`; exporter writes `resume_debug.json`.

### Recommended settings (quality + reliability)
- Plan: high
- Claims: medium (low reduces fallbacks further)
- Compose: high
- Resume: medium
- Sanitize: minimal
- Switching to gpt‑4o: reasoning toggles don’t apply; Chat Completions stability remains; finalizations not needed on 4o.

### Known limitations and polish options
- Rare Plan disclaimers (tool access) may appear in final bullets under long chains; optional: add a "fresh" finalization (no `previous_response_id`) to scrub tool context.
- SKILLS acceptance threshold can be tuned per dataset preference (stricter or looser) without prompt edits.
- Modern TECHNICAL SKILLS remain template‑curated by design (parity with 4o).

---

## Appendix — Mapping to Resume Sections (Traditional vs Modern)

### Traditional
- Summary: GPT‑5 two paragraphs → Sidebar
- Experience: LLM one‑liners → Main content (facts‑only; 210–235 chars; boundary trimming)
- Education: Curated → Main content
- Skills: LLM paraphrases from curated candidates → Sidebar (validated; fallback to candidates)
- Strengths: LLM 3 entries (icons fixed) → Sidebar (validated; fallback to curated)

### Modern
- Summary, Experience, Strengths: same as Traditional
- Technical Skills: curated from template (no LLM)

---

## Appendix — Observed Issues and Resolutions

- Plan: 400 invalid_request_error due to `temperature` in Responses → removed; finalization works; no prompt edits.
- Claims: array truncated/no text → finalization nudge with larger cap; covers both "no text" and "parse fail" paths.
- Compose: reasoning‑only final turn → finalization nudge yields clean JSON; increased cap/verbosity to avoid overly short letters.
- Resume Summary & Experience Lines: reasoning‑only/truncation → finalization nudges; debug captures added.
- Resume Experience: mid‑word cutoffs → sentence/space boundary trimming; forbid refusal/generic placeholders; require minimal facts overlap.
- Resume SKILLS: paraphrases often rejected → tuned validator to accept safe paraphrases more often (still JD/facts leak‑guarded).
- Resume STRENGTHS: defaulted when GPT‑5 produced no JSON → added finalization nudge; keep curated fallback if generation fails.

---

## Section D — End‑to‑End Flow Map (Files, Functions, Debug Captures)

This section enumerates the full pipeline (from initialization to exports) with concrete file/function references and the debug capture files written during GPT‑5 runs.

1) Initialization (Session Memory)
- Code:
  - `app/src/services/memory.ts` → memory building utilities
  - `app/src/pages/Compose.tsx` → calls `buildProfileMemory()` on first draft run
- Purpose: Load roles/skills/style from `library/` to reuse across Claims/Compose/Resume.
- Debug: Included in per‑session `applications/<session>/debug.json` under `memory`.

2) Evidence Retrieval + Evidence Filter
- Code:
  - `app/src/services/retrieval.ts` → `retrieveEvidence(jd, notes)` (loads experience/achievements/projects/education; ranks/filters)
  - `app/src/pages/Compose.tsx` → filter state and UI; initializes checks from suggested set
- Inputs: JD + Notes (“Thoughts / Rough Draft”)
- Debug: `applications/<session>/retrieval_log.json`; filter selection recorded in per‑session `debug.json`.

3) Suggest Plan (optional)
- Code: `app/src/services/llm.ts` → `suggestPlanWithChatGPT`
- Behavior (GPT‑5 Responses): Tool loop (list/search/read/parse under `library/`), high reasoning; finalization nudge (no tools) if no visible text.
- Debug captures:
  - `applications/_debug/plan.turnN.response-*.json`
  - `applications/_debug/plan.final.nudge-*.json`
  - `applications/_debug/plan.final.fallback_low-*.json`
  - `applications/_debug/plan.final-*.json`

4) Claims (Stage 1)
- Code: `app/src/services/llm.ts` → `buildClaimsWithChatGPT`
- Behavior (fallback order): typed → plain → simple → typed.low; if no text or unparsable JSON, finalization nudge (low → minimal) asks for ONLY the JSON array. Accepts array or `{claims:[…]}`.
- Debug captures:
  - `applications/_debug/claims.response.typed-*.json`
  - `applications/_debug/claims.response.plain-*.json`
  - `applications/_debug/claims.response.simple-*.json`
  - `applications/_debug/claims.response.typed.low-*.json`
  - `applications/_debug/claims.response.nudge-*.json`
  - `applications/_debug/claims.response.nudge.low-*.json`
  - `applications/_debug/claims.response.empty-*.json` (last resort)

5) Compose Cover Letter (Stage 2)
- Code: `app/src/services/llm.ts` → `composeWithChatGPT`
- Behavior (GPT‑5 Responses): Tool loop (reads `writing/style.yaml`, evidence); final no‑tools turn returns JSON `{cover_letter_md, evidence_map, warnings}` with larger cap/verbosity.
- Debug captures:
  - `applications/_debug/compose.turnN.response-*.json`
  - `applications/_debug/compose.final.nudge-*.json`
  - `applications/_debug/compose.final.fallback_low-*.json`
  - `applications/_debug/compose.final.text-*.json`

6) Sanitize and Refine
- Code: `app/src/services/llm.ts` → `sanitizeDraftWithChatGPT`, `refineDraftWithChatGPT`
- Behavior: Minimal edits; preserve claims/tense; Chat Completions (gpt‑4o) fallback intact.
- Debug: only surfaced as on‑screen messages unless error occurs.

7) Export Cover Letter HTML
- Code:
  - Frontend: `app/src/services/exportHtml.ts` → `exportHtmlCoverLetter`
  - Backend (Tauri): `app/src-tauri/src/main.rs` → `export_html_cover_letter`
- Behavior: Render Markdown → sanitized HTML; enforce portfolio/signature policy; copy assets; write file to `applications/<session>/export/cover-letter/`.

8) Resume (Editor → Export)
- Summary (Traditional)
  - Code: `app/src/services/llm.ts` → `generateResumeSummary`
  - Behavior: Responses; if reasoning‑only/empty, finalization nudge (low → minimal) with larger cap; parses two strings.
  - Debug: `applications/_debug/resume.summary.typed-*.json`, `resume.summary.nudge-*.json`, `resume.summary.nudge.low-*.json`
- Experience Lines (Traditional)
  - Code: `app/src/services/llm.ts` → `generateResumeExperienceLines`
  - Behavior: Responses; if no text/unparseable JSON, finalization nudge (low → minimal); outputs array of `{employer,line}`; Compose trims to ~210–235 chars with sentence/space boundary.
  - Post‑validator (Compose.tsx): forbid refusals/generic placeholders; require minimal facts overlap; fallback to curated default if violated.
  - Debug: `applications/_debug/resume.experience.typed-*.json`, `resume.experience.nudge-*.json`, `resume.experience.nudge.low-*.json`
- Skills (Traditional)
  - Code: `app/src/services/llm.ts` → `generateResumeSkills`
  - Behavior: Paraphrase curated candidates; validator keeps paraphrase unless JD‑only leak is high; otherwise revert to candidates.
  - Debug (in export debug file): `skills.generated_raw` vs `skills.final_used` in `applications/<session>/export/resume/resume_debug.json`
- Strengths (Traditional)
  - Code: `app/src/services/llm.ts` → `generateResumeStrengths`
  - Behavior: Responses; finalization nudge (low → minimal) on no‑text; validator; curated fallback if parse fails.
  - Debug: `applications/_debug/resume.strengths.typed-*.json`, `resume.strengths.nudge-*.json`, `resume.strengths.nudge.low-*.json`; `strengths.generated_raw` vs `final_used` in `resume_debug.json`
- Export Resume HTML (Traditional/Modern)
  - Code:
    - Frontend: `app/src/services/exportHtml.ts` → `exportHtmlResume`
    - Backend (Tauri): `app/src-tauri/src/main.rs` → `export_html_resume`
  - Behavior: Writes HTML to `applications/<session>/export/resume/`; writes `resume_debug.json` with JD keywords, experience (facts/exemplar/generated), skills, strengths; assets copied; headshot path normalized.
  - Modern template: TECHNICAL SKILLS are curated in the template (no LLM) by design.

9) Model switching and reasoning toggles
- Switching to `gpt-4o` routes to Chat Completions; reasoning toggles (effort/verbosity) don’t apply; temperatures do; finalization nudges don’t run (not required on 4o).
- On GPT‑5, the per‑step reasoning toggles in Settings are respected as described above (high/medium for tool loops; low/minimal for finalization turns only).

---

## Section E — Open Task (Temporary)

Task: Optimize GPT‑5 Claims finalization (reduce fallback ladder)

- Problem: In practice, `claims.response.typed` often returns reasoning‑only (no visible message), causing the flow to step through `plain → simple → typed.low → nudge` before usable JSON appears. This adds latency and noise in `_debug` while not changing outcome.
- Proposed (GPT‑5 only; prompts unchanged; 4o unchanged):
  - Issue the first Claims turn with `tool_choice: 'none'` (Claims does not require library tools; evidence is already embedded in the prompt).
  - After one typed attempt, if no visible text or unparsable JSON, jump directly to the finalization nudge sequence (low → minimal), skipping intermediate shapes unless the nudge fails.
- Quality considerations (note):
  - Expected neutral impact on factual quality because Claims uses provided evidence; no tool reading is needed here.
  - Small risk of brevity/format inconsistencies on the first turn; mitigated by the immediate nudge to force a clean JSON array.
  - Monitor acceptance: rate of validated claims, violation types, and time‑to‑claims; if regression appears, re‑enable one intermediate fallback before nudge.
- Instrumentation: keep `_debug/claims.response.*` captures with tags for each step; ensure `responses.http_error` captures include exception info.
- Guardrails: do not modify prompts or gpt‑4o paths; revert easily if validation metrics dip.

---

Updates — Suggest Plan Refinements (Applied)

- Motivation‑first: Bullet #1 now distills Motivation/Angle from Notes (first‑person; one line).
- Finalization nudge: aims for 6–10 concise bullets; NEVER fabricate; larger token cap; one retry if underfilled; accepts fewer bullets when appropriate.
- Post‑process: bullet normalization + near‑duplicate removal before insertion.
- Language fidelity: Nudges request output in the working language (DA/EN) to match prior turns.

## Section F — Transport Stabilization (Tauri Backend Proxy)

Objective
- Eliminate intermittent “Load failed” transport errors when calling OpenAI from the renderer by moving all OpenAI HTTP calls (GPT‑5 Responses and gpt‑4o Chat Completions) into the Tauri backend (Rust), while keeping prompts, model routing, and gpt‑4o behavior unchanged.

Non‑Goals
- No prompt changes. No changes to library/ content. No changes to gpt‑4o logic or acceptance behavior beyond transport. Do not alter filenames, export flows, or fallback semantics.

Rationale
- Renderer/WebView fetch is brittle for long, reasoning‑heavy Responses responses (finalization nudges, large JSON). Requests sometimes succeed on OpenAI’s side (appear in logs) but the renderer aborts and surfaces “Load failed”. Backend `reqwest` is robust (HTTP/2, streaming, timeouts, retries) and avoids these aborts.

Scope
- Claims, Compose, Resume helpers (Summary, Experience Lines, Skills, Strengths) when model starts with `gpt-5` (Responses API) and when using `gpt-4o` (Chat Completions) — transport only.

Design
- New Tauri commands (Rust, `app/src-tauri/src/main.rs`):
  - `openai_responses(args: { api_key: string, payload_json: string, tag?: string }) -> string`
    - Posts to `https://api.openai.com/v1/responses` with `Content-Type: application/json` and `Authorization: Bearer`.
    - Timeouts: connect 30s, read 300s. HTTP/2 enabled. Automatic gzip.
    - Retries on transport errors with jittered backoff (e.g., 500ms, 1000ms). Optional retry on 429/5xx with `Retry-After` respect.
    - Adds `Idempotency-Key` header per request (UUIDv4 or hash of payload + timestamp).
    - On success: returns raw response text. On failure: returns structured error mapped to `responses.http_error` capture (status or exception + tag + attempt + timings).
  - `openai_chat(args: { api_key: string, payload_json: string, tag?: string }) -> string`
    - Same as above, but posts to `https://api.openai.com/v1/chat/completions`.
- Debugging/captures (unchanged locations; new kinds):
  - Write `applications/_debug/responses.backend.request-*.json` (headers sans secrets, tag, minimal payload summary), `responses.backend.response-*.json` (truncated body), and `responses.http_error-*.json` on exceptions/HTTP errors.
  - Ensure no API keys are written to disk.

Frontend integration (`app/src/services/llm.ts`)
- Replace renderer `fetch` inside `responsesCreate()` with `invoke('openai_responses')` and inside Chat Completions helpers with `invoke('openai_chat')`.
- Preserve all existing behavior: prompts, tool schemas, call shapes (typed/plain/simple), finalization nudges (tool_choice: 'none'), parse retries, and debug capture semantics. Only the transport layer changes.
- Tag important calls (e.g., `claims.response.typed`, `compose.turnN`, `compose.final.nudge`, `resume.summary.nudge`) to aid correlation between backend logs and existing captures.

Security
- Never persist the API key. Redact Authorization in debug. Limit outgoing host to `api.openai.com`.

Operational notes
- Restart required after this change (Tauri code update).
- If OS/network globally blocks `api.openai.com`, errors will still occur, but backend captures will clearly indicate transport vs HTTP failures.

Testing & Acceptance
- Draft generation (Plan → Claims → Compose) succeeds 5/5 consecutive runs under normal connectivity with GPT‑5.
- No “Load failed” renderer errors during Claims/Compose/Resume.
- `responses.backend.*` debug captures appear and contain coherent data; no API key leakage.
- Finalization nudges produce parseable outputs; parse‑retry path rarely fires.
- gpt‑4o path remains identical in behavior (same prompts, temperature), just transported via backend.

Rollback Plan
- Keep a feature flag to swap transport (renderer fetch vs backend proxy) if needed, or revert to pre‑proxy commit. No data migration required.

Tasks
- [x] Add Tauri commands `openai_responses` and `openai_chat` with retries, idempotency, and debug logging.
- [x] Wire `responsesCreate()` and Chat Completions callers in `llm.ts` to use the commands.
- [x] Validate end‑to‑end; confirm stability and acceptance criteria.

Status: Completed

Notes
- Verified full Plan → Claims → Compose cycle with GPT‑5 without transport errors.
- Backend captures now include `responses.backend.request/response-*` and structured `responses.http_error-*` with status/exception.
 - Large Responses (e.g., resume finalization nudges) are now reliable; parse‑retry paths rarely fire.

---

## Section H — Quick Fixes (Post‑Proxy)

Completed
- Claims grounding gate (lightweight, model‑aware): blocks only ungrounded claims (normalized OOV ratio + unsupported outcome terms). Per‑claim debug added.
- Claims ladder trim (GPT‑5): after typed attempt, go straight to no‑tools nudge (low → minimal); only then try plain/simple/typed.low.
- Compose parse‑retry: on truncated JSON, re‑issue minimal no‑tools turn with larger cap.
- Resume SKILLS reliability (GPT‑5): no‑tools nudge ensures exact count; `skills.generated_raw` recorded; acceptance tuned to allow safe paraphrases.
- Resume STRENGTHS acceptance + visibility: tolerant validator and unconditional `strengths.generated_raw`; prefer generated strengths when validator is unavailable.
- State persistence: draft, evidence map, and filter selections persist across restarts; cleared by “Reset Session”.

To‑Do / Next
- Implement Lukafy (Section G): optional final polish step to infuse Observations/style and remove any residual ungrounded phrasing while preserving structure/citations.
- Ensure Strengths validator always emits decisions in debug (even when skipping), to ease QA.
- Monitor Claims acceptance ratios and adjust thresholds minimally if needed (no prompt changes).

---

Additional Improvements (Applied)

- Contextual Suggestion (Compose): Replaced static English “tactics” with a GPT‑5–generated, context‑aware suggestion line (JD + validated claims + persona). Strict validator enforces language match (DA/EN), overlap with JD/claims, and length window; suggestion is omitted if not additive.
- Evidence Filter UX: “Apply” auto‑loads Suggested if needed and posts a selection summary. After Plan, Suggested auto‑loads, filter opens on Suggested, and plan‑referenced items are preselected.
- Danish Parity: Claims validator includes JD tokens in the grounding lexicon and raises OOV tolerance for Danish; AI‑leaning retrieval pulls up to 2 projects to reduce false rejections.
- Refine Draft: Prompt updated to apply the user’s instruction fully; defaults to retain important narrative details; JD passed for language alignment; no new facts/orgs/tools/metrics beyond the draft by default. Fallback routed via backend proxy; disabled on empty input; “No visible changes” feedback when identical.
- History Editor: Fixed absolute‑path save in backend so Save/PDF work from the History tab editors.
- Progress Banner: Added for Plan, Draft, Summary, and Resume export with intelligent subtext; monotonic bar.
- Export Resume Digest: Post‑export modal summarizes adapted sections with Copy + Open in Finder.
- Toolbar: Grouped into stages (Develop, Save, Polish, Export) with icons and stacked buttons for clarity.

## Section G — Lukafy Final Polish (To‑Do)

Objective
- Add an optional, user‑triggered “Lukafy” step after Compose that preserves the draft’s structure and citations while:
  - Tightening factual grounding against `evidence_map` (remove/soften ungrounded phrases; no new facts/metrics/orgs).
  - Infusing personal voice using the Observations document and key rules from `writing/style.yaml` (tone, phrasing, dash policy).

Inputs
- `cover_letter_md` and `evidence_map` from Compose (read‑only; do not change citations).
- Persona style file `library/writing/lukafy.yaml` (authoritative, style‑only):
  - Encodes abstracted style dimensions (warmth, cadence, directness, connector types, verb themes, imagery tolerance), opener/closer patterns (goals, not lines), anti‑robot heuristics, and optional controls (`micro_flourish`, `merge_similar_paragraphs`, `max_merges`).
  - Built offline from `./Data-inputs/workfiles/Luka/personality_observations.txt` and prior letters (DA/EN). Observations are NOT passed verbatim at runtime.
- JD text for language and terminology alignment (no addition of JD‑only facts).

Hard Constraints
- No new facts, metrics, orgs, tools beyond the current draft.
- Preserve first‑person voice and portfolio policy.
- Maintain overall narrative (opener → claims → proof → close) and all citations (evidence_map unchanged).
- Language fidelity: match JD language (DA/EN) exclusively.

Outputs
- Revised `cover_letter_md` (narrative retained, grounded, “Luka‑ified”).
- Optional merges: If `merge_similar_paragraphs` is on, merge up to `max_merges` adjacent paragraphs with strong topical overlap (e.g., closely related AI/LLM themes) for cohesion; keep all details; no fabricated bridges.
- `warnings` if any requested stylistic move was skipped due to constraints.
- Debug captures: `lukafy.request-*`, `lukafy.response-*`, and minimal `lukafy.diff-*` (no secrets).

Placement
- UI: Add a “Lukafy (style polish)” button in the Polish stage (Compose toolbar). Opens a modal with:
  - Preview (before/after), Style goals (1‑liner), toggles (`micro_flourish`, `merge_similar_paragraphs`, `max_merges`).
  - Actions: Polish → Accept → Revert.
  - Runs one Responses call (tool_choice: 'none') with JD + lukafy.yaml + draft/evidence_map (read‑only).
 
Versioning (in‑session + optional archive)
- Lukafy Modal: maintains a small in‑session history of polished outputs (Prev/Next) persisted in localStorage; cleared by “Reset Session”.
- Main editor: Undo/Redo for accepted drafts (Lukafy/Refine/manual), persisted in localStorage; cleared by “Reset Session”.
- Output archive: On Accept, the polished draft is also written to `applications/<title>-<company>-<YYYY-MM-DD>/output-archive/<timestamp>-lukafy.md` (same for Refine — `*-refine.md`), so prior outputs remain accessible outside the app.

Guardrails
- Lukafy is optional and additive; does not alter prior flows.
- style.yaml is not passed at runtime; lukafy.yaml is the single style source for Lukafy. A preflight check ensures no direct contradictions with global policies (e.g., URL policy, dash usage).
- gpt‑4o fallback unchanged.

Tasks
- [ ] Add Lukafy command in services (reuse `responsesCreate`); tag captures `lukafy.*`.
- [ ] Wire UI button and modal confirmation.
- [ ] Pass Observations + style rules; enforce hard constraints in the prompt wrapper.

User Instruction (optional)
- Add a small free‑form text field in the Lukafy modal (1–2 sentences) to steer polish without changing facts.
  - Examples:
    - “Rewrite with a clear narrative of passion about applied AI training — more personal than formal.”
    - “Tighten flow and reduce corporate phrasing; keep first person.”
  - Guardrails (strict):
    - Must not introduce new facts, metrics, employers, or tool claims not present in claims/evidence.
    - Treat user instruction as tone/structure guidance only; no new content besides connective tissue.
    - Respect `writing/style.yaml` and portfolio policy.

Language & Tone Alignment
- Lukafy output must match the JD language (EN/DA) and inherit tone rules from `writing/style.yaml`.
- If inputs are mixed‑language, prefer the JD language.
- Emit `warnings` when any requested edit is dropped due to hard constraints.

Placement and UX
- Modal shows:
  - The current draft preview (left), guidance field + constraints summary (right).
  - “Polish” button triggers a single Responses call (`tool_choice: 'none'`, low effort), then shows a diff‑preview.
  - Keep a one‑click “Revert” to the original draft for safety.

Debug and Traceability
- Captures: `lukafy.request-*` (payload summary with redactions), `lukafy.response-*` (preview text), and a minimal `lukafy.diff-*` (line‑oriented change list).
- Do not write API keys or full profile data; only include hashes/lengths where needed.

Out‑of‑Scope (initial)
- No prompt engineering beyond tone/style; no new claims; no re‑grounding or new citations (future consideration only).

Open Question
- Should Lukafy run automatically before export, or remain user‑triggered only? (Default: user‑triggered.)

---

## Section H — Quick Fixes (Post‑Proxy)

Low‑risk improvements unlocked by backend stability (no prompt changes):
- Claims grounding (minimal):
  - Add a lexical OOV ratio gate (normalize tokens; reject if overlap/total > ~0.30–0.35) and block unsupported “assertive outcome” tokens (e.g., validate/validation, ROI) unless present in evidence. Emit per‑claim validator debug. (Status: Pending approval.)
- Claims ladder trim (GPT‑5 only):
  - First turn `tool_choice: 'none'` (Claims doesn’t need tools). If no usable text, jump directly to nudge (low → minimal). Keeps 4–5 extra calls off the hot path. (Status: In Section E; not yet applied.)
- Nudge token caps (already raised):
  - Keep higher caps on compose finalization and parse‑retry to avoid truncation.
- Debug completeness:
  - Ensure `skills.generated_raw`, `strengths.generated_raw`, and `strengths.validator` always recorded in `resume_debug.json` (done), aiding QA without changing outputs.
