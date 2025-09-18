LLM Integration (OpenAI)

Goals
- Allow the model to dynamically explore the `library/` folder (list/search/read/parse) and think with the full dataset when composing.
- Enforce evidence‑gated facts and novelty/style guardrails.
- Prefer the most relevant, role‑aligned evidence via light heuristics (e.g., agency creative for copywriting).

Tooling (exposed to the model)
- `listFiles(dir: string)` → returns file paths under `library/` (scoped).
- `search(query: string, glob?: string[])` → grep‑style hits with path + line contexts.
- `readFile(path: string, start?: number, end?: number)` → returns file content (supports chunking).
- `parseYaml(path: string, jsonPointerPaths?: string[])` → returns selected YAML segments.

Policy (prompted to the model)
- You must ground claims in evidence from `library/`. Do not fabricate achievements or metrics.
- Cite selected evidence via `evidence_map` (experience bullet IDs, achievement IDs, project IDs, phrasing refs with file + index).
- Apply tone/structure from `writing/style.yaml`; respect novelty rules (rephrase; verbatim only for taglines/quotes).
- Fetch only what you need; prefer targeted reads over full files. Use search to find likely sections.
- Language: auto‑detect from JD; use Danish dash when `lang=da`.
 - Innovation gating (Admin/CS): detect innovation terms strictly (whole‑word `AI`/`LLM`, exact `innovation/innovative/prototype/prototyping/automation`).

Retrieval Strategy (hybrid)
- Extract umbrellas/facets and aliases from JD using `taxonomy/tags.yaml` and `skills/skills.yaml`.
- Match JD keywords to role bullets, achievements, and projects; include phrasing cues (claims/proofs) for style guidance only.
- Rank evidence by JD relevance + recency + explicit matches; deduplicate overlapping proof. Minor stopword filtering reduces generic JD inflation.
- Copywriter bias: when JD signals copy/brand/story/campaign/tone-of-voice/creative, boost bullets from agency/creative roles (Nord DDB, Pong; or roles with `functions: [creative]`) and prefer at least one agency experience claim when available. For projects, boost creative portfolio items (e.g., `chili-med-ild`, `karen-volf`, `smag`, `damn-good-coffee`).
- Admin/CS gating: deprioritize creative/tech projects unless JD invites innovation; allow operational projects like `hoa-ai-responder` for Admin/CS.

Outputs
- `cover_letter.md` (draft)
- `evidence_map.json` (machine‑readable citations)
- Warnings for unsupported claims with suggestions to remove or confirm.
- `debug.json` (session memory, raw/validated claims, violations, per-claim tense allowance, angleBridge, suggestionLine, model used)
- HTML export (cover letter): rendered from composed Markdown → sanitized HTML inside the selected template; portfolio/footer policy enforced; assets copied per variant (see Exports).
 - HTML export (resume): populated from `library/` with angle‑aware, length‑bound generation for Summary/Strengths/experience micro‑rewrites; assets copied per variant.

Prompting & Composition
- Claims JSON → per‑claim validation (tense, tool provenance) → compose strictly from validated claims.
- Angle bridge: one‑sentence differentiator derived from validated AI/prototyping claims; context‑aware (Copy/PM/UX/Strategy/Ops); inserts after the most relevant proof; no new facts.
- Suggestion line: optional, GPT‑5–generated one‑liner (contextualized to JD + validated claims + persona). A validator enforces DA/EN language match, sufficient overlap with JD/claims, and a length window; omitted if not additive.
- Suggest Plan (pre‑compose): separate system prompt with tool‑calling that browses `library/` and returns a short, plain‑text plan to seed the Notes field. Plan tone: Minimal/Guided/Expressive.
  - Motivation‑first: Bullet #1 distills Motivation/Angle from Notes (first‑person; one line).
  - Finalization: aims for 6–10 concise bullets; NEVER fabricate; larger cap; one retry if underfilled; accepts fewer bullets when appropriate.
  - Post‑process: normalize bullet markers and remove near‑duplicates before insertion; DA/EN fidelity preserved.
  - Strict browsing: the app retries with strict browsing if tools were not used on the first pass. A Settings toggle can force strict on the first run.
 - Resume fields: field‑specific prompts with strict novelty and length constraints. Summary uses two short paragraphs; strengths copy adheres to icon themes; experience rephrases within a small delta (fallback to original on violations).

Voice, Openers, and Tactics — where to adjust
- Cover‑letter opener bias:
  - Source of truth: `library/writing/style.yaml` under `cover_letter_structure_en.openings` and `exemplars_en` (and DA equivalents). These examples strongly shape first sentences.
  - Composer prompt: `composeSystemPrompt` in `app/src/lib/prompts.ts` references style and structure; changes to style.yaml will flow into drafting.
  - Action: diversify/rotate opener exemplars or add constraints in the system prompt to reduce repetition.
- First‑person voice:
  - Enforced in prompts (plan and summary use first person); cover‑letter already writes in “I/my”. Adjust in `composeSystemPrompt` if needed.
- A/B‑testing suggestion frequency:
  - Source: the “Optional differentiator suggestion” line in `composeSystemPrompt` includes an example about “A/B test tone across channels” — this seeds frequent A/B suggestions.
  - Secondary: the Suggestion engine (`app/src/services/suggest.ts`) has a small tactic library; it currently filters A/B suggestions if the JD already mentions A/B.
  - Action: rephrase/remove the A/B example in `composeSystemPrompt`, and/or add varied tactics in `suggest.ts` to reduce repetition.

Logging
- Every tool call recorded to `retrieval_log.json` with timestamp, args, and brief reason.
 - Suggest Plan adds a `plan` entry and logs its tool calls; debug.json captures the plan text and model.

Provider
- ChatGPT (OpenAI) with function/tool calling.
- Gemini plug‑in point mirrors the same tool signature; switchable in settings.
- Model selection: default `gpt-5` (Responses API; temperature not sent) with automatic fallback to `gpt-4o` (Chat Completions via backend proxy) if unavailable; actual model used is shown in UI and recorded in `debug.json`.

Lukafy — style‑only polish (post‑Compose)
- Purpose: preserve content/citations and rewrite to Luka’s personal voice (DA/EN) using `library/writing/lukafy.yaml` style dimensions (semantic/rhetorical), not fixed phrases.
- Inputs: current draft, JD, lukafy.yaml; optional style goals; toggles — micro_flourish (1 line max; off by default) and merge_similar_paragraphs (on by default; max_merges=1).
- Guards: no new facts/orgs/tools/metrics beyond draft; evidence_map unchanged; portfolio/signature policy preserved; JD language only.
- Transport: one GPT‑5 Responses call (tool_choice:none).
- Debug: `lukafy.request-*`, `lukafy.response-*`.

Portfolio Linking Policy
- No in‑paragraph URLs.
- If a project claim is used, footer is: “Please see more selected work at www.lukalike.com”. Otherwise: “www.lukalike.com”.
- If the JD explicitly requests a portfolio/work samples/showreel, include a brief in‑body textual mention (no URL) and still add the footer site line.
