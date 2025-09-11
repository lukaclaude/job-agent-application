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

Phase 7 — Quality & UX Polish
- Loading states, error handling, network failures, retry.
- Optional: redact PII in logs; copy‑to‑clipboard; markdown preview.

Phase 8 — Optional Enhancements (post‑MVP)
- HTML export tab using templates (cover letter, then resume).
- Resume suggestions (role ordering, bullet selection, diff view).
- Provider switch: Gemini; embedding index; local model fallback.

Non‑Goals (for MVP)
- Full resume builder UI.
- Complex embedding infra; server components.

Acceptance Criteria (MVP)
- Generates a grounded cover letter draft from inputs with citations.
- Enforces novelty and style rules; no fabrication of facts.
- Exports with correct naming and complete logs.
- Chat loop supports iterative refinement and quick transforms.

