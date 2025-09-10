Library: Luka Claudewitz — Canonical Dataset

Purpose
- Single source of truth about Luka (facts, phrasing, provenance) to enable future tooling without losing voice.
- Bilingual-ready (EN/DA) while keeping facts language-neutral; locale-specific style recorded separately.
- Data-only layer with sources. No generation logic baked in; this is the foundation for all future resumes/letters.

Core Concept
- Evidence-first: Experiences, education, projects, and achievements are factual, small, citable units with sources.
- Directional phrasing: We store verbatim phrasing variants you’ve actually used, but future drafts must rephrase (style cues, not templates).
- Voice profile: Tone, rhythm, typography (e.g., Danish dash “ - ”), and exemplars guide style without forcing stock sentences.
- Umbrella taxonomy: Skills and phrasing are organized under broad umbrellas with facets to avoid silos and keep reuse flexible.

Structure
- identity/identity.yaml — profile (locations, languages, links, education with descriptions and sources)
- taxonomy/tags.yaml — language codes, tools/domains, and umbrella families with facets
- skills/skills.yaml — skills with proficiency, aliases (EN/DA), umbrella + facets, and evidence refs
- experience/*.yaml — one file per role (dates, summary, factual bullets, project refs, sources)
- projects/*.yaml — one file per project (problem/insight/solution when present; sources)
  (Note: set `portfolio_link` as `lukalike.com/<slug>.html`)
- achievements/*.yaml — cross-cutting wins with impact + sources
- phrasing/*.yaml — capability-specific variants (EN/DA) with context + metadata (move, register, umbrella/facets)
- personality/personality.yaml — traits, interests, work style (as-is from source)
- writing/style.yaml — tone, structure guidance, exemplars, novelty rules (rephrase over reuse)
- wants/wants.yaml — basic preferences (locations, languages) to support tailoring
- sources/sources.yaml — list of source files/globs used for extraction
- index/manifest.yaml — dataset map and version metadata

Taxonomy (Umbrellas → Facets)
- Automation & Systems: llm_ai, scripting, integrations, system_orchestration, infra_fluency
- Delivery & Operations: project_management, change_management, program_management, implementation, partner_ops
- Narrative & Design: creative_direction, copywriting, brand_storytelling, content_strategy
- Experience Design: ux_writing, content_design, ux_ui, research_collaboration
- Strategy & Analysis: business_strategy, roadmapping, measurement, research_insight
- Customer & Growth: cx_crm, enablement, service_quality, marketing_ops
- Prototyping & Experimentation: rapid_prototyping, poc, vibe_coding
- Bridging & Translation: translate_complexity, stakeholder_alignment, cross_disciplinary

Conventions
- Facts first: Never invent; copy wording only when sourced; otherwise store neutral facts.
- Provenance: Every record lists source path(s) and anchors/notes when applicable.
- Language: Facts are neutral; EN/DA variants only where they exist. Style preferences live in writing/style.yaml.
- Dates/Metrics: Use spans/years and exact/approx text as given (keep ~ when present).

How To Add New Data (for humans or agents)
- New role (experience):
  - Create `experience/<org_or_role>.yaml` with: `org`, `title`, optional `role_aliases`, optional `location`, `period {start_year, end_year|end: present}`, `summary`, `functions` (legacy tags ok), `bullets` (each with unique `id` and `text`), optional `project_refs`, and `sources`.
  - Bullet IDs: prefix with a stable key (e.g., `nnit-b1`), increment numerically.
  - Do not invent metrics; copy only what’s present. Add new bullets only if supported by sources.
  - If the role appears under a different title elsewhere (e.g., Service Manager vs Change Manager), add that to `role_aliases`.
- New skill:
  - Edit `skills/skills.yaml`: add entry with `id`, `name_en`, `summary_en` (from sources), `aliases_en`/`aliases_da`, `umbrella`, `facets`, `evidence_refs` (experience file names and project IDs), and `last_used_year`, `confidence`.
  - Keep skills broad; avoid duplicating tools unless it’s meaningful for tailoring.
- New project:
  - Add `projects/<id>.yaml` with `id`, `title`, `description` or `problem/insight/solution` if present, `category`, `tags`, `portfolio_link: lukalike.com/<slug>.html`, optional `your_role`, `sources`. Link from roles via `project_refs`.
- New achievement:
  - Add `achievements/<id>.yaml` with `title`, `period` or `year`, `context`, `impact`, `skills`, `evidence` (link to role or project), and `sources`.
- New phrasing variant (directional, not templates):
  - Add to existing capability file under `phrasing/*.yaml` or create a new one. Include: `context_role`, `lang`, `doc_type`, `rhetorical_move` (hook/claim/proof/close/positioning), `register`, `facets`, `text` (verbatim), and `source_path`.
  - Do not reuse phrasing verbatim in outputs; see novelty rules in `writing/style.yaml`.
- Preferences (wants):
  - Edit `wants/wants.yaml` to update preferred locations/languages (and, if desired later, role/language defaults).

Minimal Steps To Draft (manually)
- Pick target role + language. Select relevant evidence from `experience/*` and `achievements/*`.
- Skim `phrasing/*` for the right capability/context to sense tone; rephrase in your own words.
- Apply tone/typography from `writing/style.yaml` (e.g., Danish dash).
- Keep claims traceable by noting which bullet IDs support each paragraph.

Ground Rules (to keep data useful)
- Relevance: Add only items that help compose truthful, strong cover letters/resumes.
- Provenance: Every fact must cite a source file; no invention.
- Bilingual: Facts remain language-neutral; only add EN/DA text where it exists.
- Non‑prescriptive: Guides are optional and non‑binding. Automated systems should use the dataset only.

Phrasing Variants (How to use)
- Purpose: Capture how Luka naturally writes about a capability in specific contexts (role, language, doc type).
- Directional: Treat variants as inspiration and pattern references (hook/claim/proof/close, register), not as lines to copy.
- Metadata: Each variant includes rhetorical_move and register and is tagged with umbrella/facets.
- Novelty: writing/style.yaml codifies rephrase-over-reuse; only taglines/quotes may be verbatim.

Quick Manual Use (no tooling required)
- Cover letter (fast path):
  1) Pick target role + language.
  2) From experience/* and achievements/* select 3–6 evidence bullets relevant to the JD.
  3) Skim phrasing/* for the matching capability + context to sense tone and structure; rephrase in your own words.
  4) Apply writing/style.yaml tone and typography (e.g., Danish dash).
  5) Keep claims traceable by noting which evidence bullets support each paragraph.
- Resume (fast path):
  1) Select role order most relevant to the JD.
  2) Under each role, choose bullets aligned to requirements; add metrics where they exist.
  3) Build a skills block using skills/skills.yaml (aliases to match JD wording) and keep only supported items.

Adding Data
- New experience: add experience/*.yaml with bullets and sources.
- New project: add projects/*.yaml; include problem/insight/solution if present and source.
- New achievement: add achievements/*.yaml with impact and source.
- New phrasing: add phrasing/*.yaml under the right capability and annotate with move/register/umbrella/facets.
- New skills: add in skills/skills.yaml with aliases (EN/DA), umbrella, facets, and evidence refs.

Notes
- This dataset is intentionally model-agnostic. Future tools should retrieve evidence first, then apply style/phrasing patterns with required rephrasing and bilingual rules.

Field Schemas (reference)

Experience (experience/*.yaml)
```
org: "<Organization>"
title: "<Title>"
# Optional
role_aliases: ["<Alias>"]
location: "<City, Country>"
period:
  start_year: YYYY
  end_year: YYYY  # or: end: present
summary: |
  One-paragraph factual summary.
functions: [business, technology, ...]
bullets:
  - id: <short-key>-b1
    text: "Factual bullet with impact/metric if present."
  - id: <short-key>-b2
    text: "..."
# Optional
project_refs: [<project-id>]
sources:
  - path: Data-inputs/.../<file>.txt|.rtf
    anchor: "Context or quote (optional)"
```

Achievement (achievements/*.yaml)
```
id: <kebab-id>
title: "<Title>"
# Either `year` or a `period` block
year: YYYY
# or
period:
  start_year: YYYY
  end_year: YYYY
context: "Where/role context"
impact: "Outcome/recognition/metric"
skills: [<skill-id>, ...]
evidence:
  - experience: <experience-file.yaml>
  - projects: [<project-id>]
sources:
  - path: Data-inputs/.../<file>.txt|.rtf
    anchor: "(optional)"
```

Phrasing (phrasing/*.yaml)
```
capability: <skill-id>
umbrella: <umbrella-id>
variants:
  - context_role: "<Role/Context>"
    lang: en|da
    doc_type: cover_letter|resume
    rhetorical_move: hook|claim|proof|close|positioning|principle
    register: casual|balanced|formal
    facets: [<facet-id>, ...]
    text: |
      Verbatim sentence(s) from real materials.
    # Optional
    context_note: "e.g., personal experimentation; basic familiarity"
    source_path: Data-inputs/.../<file>.txt|.rtf
```

Versioning
- The manifest `version` tracks dataset milestones. See CHANGELOG.md for details.
- Current: 0.2.0 — umbrellas/facets mapping, bullet IDs, DA phrasing, achievements, tool groups, wants, expanded docs.

Phrasing Metadata (Semantics)
- capability: underlying skill theme (e.g., ai_and_automation, project_management)
- umbrella: high‑level family (e.g., automation_systems, delivery_operations)
- facets: specific angles within the umbrella (e.g., llm_ai, stakeholder_alignment)
- context_role: human‑readable role context (e.g., “Associate Technical Program Manager (LEGO)”) 
- lang/doc_type: language (en/da) and document type (cover_letter/resume)
- rhetorical_move: hook, claim, proof, close, positioning, principle
- register: casual, balanced, formal
- text: verbatim sentence(s) from real materials; do not reuse verbatim in outputs
- source_path: path to the exact .txt/.rtf file in Data-inputs

ID & Naming Conventions
- Experience bullets: `<short-role-key>-b<number>` (e.g., `nnit-b3`, `pong-b2`). Keep stable once assigned.
- Achievements/projects: short, kebab‑case IDs.
- Phrasing files: one capability per file; group variants by context.

Tool Groups & Exposure
- `tool_groups` in taxonomy/tags.yaml capture assistants/CLIs and creative tools as groups to avoid overstating specialization.
- Individual tool mentions should remain in phrasing with context notes (e.g., “personal experimentation; basic familiarity”).

Optional Guides
- The `guides/` folder contains non‑prescriptive, human‑oriented quick notes. They are not part of the dataset interface and can be removed entirely without loss.

Agent Quickstart (compose without rules)
- Inputs: job description + target language + desired umbrellas/facets.
- Retrieve:
  - Experience bullets whose text/aliases match job requirements (use bullet IDs to cite).
  - Achievements relevant to the domain/impact.
  - Phrasing variants matching capability + language to guide voice (never copy; rephrase).
- Compose:
  - Cover letter: craft a hook; align contributions to JD; weave 2–3 evidences; close confidently.
  - Resume: order roles by relevance; select bullets with impact; map skills aliases to JD wording.
- Style: apply writing/style.yaml (tone, novelty rules, Danish dash where relevant).
- Output: keep a simple `evidence_map` (bullet IDs/achievement IDs) for traceability.
