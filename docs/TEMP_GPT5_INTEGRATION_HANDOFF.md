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
