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
 - Suggest Plan refinements: Motivation‑first bullet from Notes; finalization nudge aiming 6–10 bullets (no fabrication) with one retry; bullet normalization/de‑dup; DA/EN fidelity.
 - Contextual Suggestion: replace static one‑liners with GPT‑5 generated, validated suggestions (DA/EN language match, JD/claims overlap, length window); omit if not additive.
 - Danish parity: validator includes JD tokens; DA OOV tolerance; AI roles retrieval pulls 2 projects to reduce false rejections.
 - Refine rewrite: JD‑aware; defaults to retain important details; no new facts/orgs/tools/metrics beyond the draft; backend proxy fallback; empty‑input disabled; no‑change feedback.
 - Lukafy: style‑only polish (DA/EN) driven by semantic `lukafy.yaml`; micro‑flourish + merge‑similar‑paragraphs controls; modal preview; version cycling; output‑archive.
 - Progress banner across Plan/Draft/Summary/Resume export; Export Resume digest modal.
 - Toolbar grouped with icons and stacked buttons; Undo/Redo for editor.

## [0.0.1] - 2025-09-11
### Added
- Project documentation: overview, plan, decisions, exports, LLM integration, worklog.
- `applications/` history folder stub.
