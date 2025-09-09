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
- achievements/*.yaml — cross-cutting wins with impact + sources
- phrasing/*.yaml — capability-specific variants (EN/DA) with context + metadata (move, register, umbrella/facets)
- personality/personality.yaml — traits, interests, work style (as-is from source)
- writing/style.yaml — tone, structure guidance, exemplars, novelty rules (rephrase over reuse)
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
