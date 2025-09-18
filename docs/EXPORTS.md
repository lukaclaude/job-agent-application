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
 - `output-archive/`: accepted versions of polished drafts for later reference outside the app.
   - `<YYYYMMDD-HHMMSS>-lukafy.md` — accepted Lukafy result
   - `<YYYYMMDD-HHMMSS>-refine.md` — accepted Refine result

HTML Exports (Cover Letter)
- Path: `applications/<title>-<company>-<YYYY-MM-DD>/export/cover-letter/`
- Contents:
  - `assets/` — copied from `templates/<variant>/assets/` (preserve `CV files/` casing and paths)
  - `<Role> - <Company> - <DocType> - Luka Claudewitz.html` — rendered employer‑facing HTML
  - `data.cover_letter.<lang>.json` — the JSON used to populate placeholders (optional; for transparency)
- Behavior:
  - Template: `templates/<variant>/cover_letter/template.html`
  - Placeholder replacement from session: `{{LANG}}`, `{{NAME}}`, `{{TAGLINE}}`, `{{LOCATION}}`, `{{PHONE_TEXT}}`, `{{PHONE_HREF}}`, `{{EMAIL_TEXT}}`, `{{EMAIL_HREF}}`, `{{PORTFOLIO_TEXT}}`, `{{PORTFOLIO_HREF}}`, `{{LETTER_BODY}}`
  - `LETTER_BODY` is composed Markdown rendered to sanitized HTML; portfolio/footer policy enforced (no in‑paragraph URLs; footer normalization; in‑body mention only when JD requests it)
- Asset path rewrite: `../assets/...` → `assets/...`

HTML Exports (Resume)
- Path: `applications/<title>-<company>-<YYYY-MM-DD>/export/resume/`
- Contents:
  - `assets/` — copied from `templates/<variant>/assets/`
  - `<Role> - <Company> - Resume|CV - Luka Claudewitz.html` — rendered employer‑facing HTML (EN=Resume; DA=CV)
  - `resume_debug.json` — debug log capturing generation inputs/outputs (summary, experience candidates, skills, strengths)
  - `data.resume.<lang>.json` — optional: a minimal JSON snapshot of placeholders used to render the template (for transparency/reproducibility)
- Behavior:
  - Template: `templates/<variant>/resume/template.html` (Traditional or Modern)
  - Placeholders: `{{LANG}}`, `{{CV_LABEL}}`, `{{NAME}}`, `{{TAGLINE}}`, `{{CONTACT_LIST}}`, `{{SUMMARY_LIST}}`, `{{EXPERIENCE_LIST}}`, `{{EDUCATION_LIST}}`, `{{SKILLS_LIST}}`, `{{STRENGTHS_LIST}}`, and Modern’s `{{TECHNICAL_SKILLS_LIST}}`. Traditional also uses `{{HEADSHOT}}`.
  - Path rewrite: asset links in the template are rewritten to `assets/...` when needed (e.g., CSS, images). Modern headshot uses a fixed asset path under `assets/CV files/...`.

Resume Data Snapshot JSON (proposed)
- File: `data.resume.<lang>.json`
- Purpose: render-only snapshot of values used for template replacement; enables reproducible rendering and History reloads without re-running LLMs.
- Example schema (minimal, stable):
  {
    "variant": "traditional" | "modern",
    "lang": "en" | "da",
    "company": string,           // optional; for trace
    "role": string,              // optional; for trace
    "cv_label": string,          // "Resume" or "CV" label text
    "identity": {
      "name": string,
      "tagline": string,
      "contact": {
        "phone_text": string | null,
        "phone_href": string | null,
        "email_text": string | null,
        "email_href": string | null,
        "website_text": string | null,
        "website_href": string | null,
        "location": string | null
      },
      "headshot": string | null  // Traditional only; path relative to export root
    },
    "summary": string[],
    "experience": [
      { "employer": string, "title": string, "period": string, "description": string }
    ],
    "education": [
      { "institution": string, "period": string, "description": string }
    ],
    "skills": string[] | null,   // Traditional only; null/omit for Modern
    "strengths": [ { "icon": string, "title": string, "description": string } ]
    // Modern technical_skills are curated in the template and not included here by default
  }

Export Args Snapshot (proposed)
- Files: `export.resume.args.json`, `export.cover_letter.args.json`
- Purpose: persistent snapshot to support History “Reload Settings” and easy re-export with small edits.
- Example `export.resume.args.json` schema:
  {
    "variant": "traditional" | "modern",
    "lang": "en" | "da",
    "title": string,              // role input used to name files
    "company": string,
    "cv_label": string,
    "include_strengths": boolean,
    "overwrite": boolean,
    "identity_overrides": {       // same shape as data.identity
      "name": string,
      "tagline": string,
      "contact": { ... },
      "headshot": string | null
    },
    "paths": {
      "data_resume_json": string, // e.g., "data.resume.en.json"
      "resume_debug_json": string,
      "assets_dir": string
    },
    "created_at": string          // ISO timestamp
  }

Naming Rules
- Cover letter: `title-company-cover-letter-luka_claudewitz-<HHMM>.md`
- Future resume: `title-company-resume-luka_claudewitz.md`
- Characters: lowercase where possible; spaces replaced with `-`; strip unsafe filesystem chars.

Employer‑Facing HTML Filenames
- Pattern: `<Role> - <Company> - <DocType> - Luka Claudewitz.html`
- DocType mapping: EN cover letter → “Cover Letter”; DA cover letter → “Ansøgning”; EN resume → “Resume”; DA resume → “CV”.
- Overwrite handling: prompt to confirm or append a suffix.

Privacy Notes
- Avoid committing sensitive `applications/` entries unless intended; consider a separate private branch or redaction.
- Logs are for transparency; redact PII in a future toggle if required.
