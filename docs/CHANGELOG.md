# Changelog (App Layer)

All notable changes to the app will be documented in this file.

The dataset changelog remains in `library/CHANGELOG.md`.

## [Unreleased]
### Added
- Documentation for HTML export (cover letter): asset copy strategy, employer filename convention, run steps.
 - Documentation for Resume HTML export plan: angle‑aware, length‑bound summary; strengths icon mapping; experience micro‑rewrites; gating by cover‑letter.
 - Cover‑letter opener rubric (EN/DA) in style.yaml; composer opener guidance (human, adaptive, segues to proof).
 - Claims prompt refinements: first‑person‑friendly phrasing; forbid unsupported tools/metrics/employers.
 - Spinners and working states for Suggest Plan, Generate Draft, Sanitize, Refine, Generate Summary, Export.
 - Modern template: headshot shape update (remove hex mask); strengths spacing correction.
 - Resume guard tuning: accept small paraphrases for Skills/Strengths; add safe lexicon; emit raw vs final selections in resume_debug.json.
 - Plan prompt: “ultimate purpose” line; evidence grounding and cross‑skill Idea guidance.

## [0.0.1] - 2025-09-11
### Added
- Project documentation: overview, plan, decisions, exports, LLM integration, worklog.
- `applications/` history folder stub.
