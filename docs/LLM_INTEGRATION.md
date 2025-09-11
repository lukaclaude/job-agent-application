caLLM Integration (ChatGPT default)

Goals
- Allow the model to dynamically explore the `library/` folder (list/search/read/parse) and think with the full dataset when composing.
- Enforce evidence‑gated facts and novelty/style guardrails.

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

Retrieval Strategy (hybrid)
- Extract umbrellas/facets and aliases from JD using `taxonomy/tags.yaml` and `skills/skills.yaml`.
- Match JD keywords to role bullets, achievements, and projects; include phrasing cues (claims/proofs) for style guidance only.
- Rank evidence by JD relevance + recency + explicit matches; deduplicate overlapping proof.

Outputs
- `cover_letter.md` (draft)
- `evidence_map.json` (machine‑readable citations)
- Warnings for unsupported claims with suggestions to remove or confirm.

Logging
- Every tool call recorded to `retrieval_log.json` with timestamp, args, and brief reason.

Provider
- ChatGPT (OpenAI) with function/tool calling.
- Gemini plug‑in point mirrors the same tool signature; switchable in settings.

