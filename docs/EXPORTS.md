Exports & History (artifacts and naming)

Session Folder
- Path: `applications/<title>-<company>-<YYYY-MM-DD>/`
- Purpose: Keep all artifacts for a single application together for traceability and future "History" UI.

Files
- `jd.txt`: Raw job description provided.
- `notes.md`: Your rough draft / thoughts included as input.
- `title-company-cover-letter-luka_claudewitz-<HHMM>.md`: Final Markdown draft for the cover letter (time‑suffixed to avoid overwrites).
- `evidence_map.json`: Structured citation of all evidence used.
  - Example shape:
    {
      "experience_bullets": [{"id": "nnit-b2", "file": "experience/novo-nordisk-it_change-manager.yaml"}],
      "achievements": ["nnit_change_efficiency"],
      "phrasing_refs": ["phrasing/ai_and_automation.yaml#variant:1"],
      "projects": ["aisha"]
    }
- `retrieval_log.json`: Queries run, files read, ranking scores, and decisions.
- `chat.jsonl`: Transcript of the conversation (JSON Lines) for replay.
- `debug.json`: Session memory, raw/validated claims, violations, per-claim tense flags, `angleBridge`, `suggestionLine`, and `{ model: { claims, compose } }` showing actual models used.

Naming Rules
- Cover letter: `title-company-cover-letter-luka_claudewitz-<HHMM>.md`
- Future resume: `title-company-resume-luka_claudewitz.md`
- Characters: lowercase where possible; spaces replaced with `-`; strip unsafe filesystem chars.

Privacy Notes
- Avoid committing sensitive `applications/` entries unless intended; consider a separate private branch or redaction.
- Logs are for transparency; redact PII in a future toggle if required.
