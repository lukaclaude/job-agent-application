# Library Enrichment Notes — Resume & Cover-Letter Support

Purpose: capture source-backed details that can strengthen the facts, skills, phrasing, and provenance inside `job-agent/library/` so the agent can compose richer, more versatile applications across the different job types you pursue. Use these notes to update the dataset while keeping every addition grounded in real work you’ve done.

---

# library/projects/ai-analyst.yaml
- Update `solution` to spell out the five-stage automation (Sheets data source -> 10k+ line Google Apps Script engine for aggregation -> two-call Perplexity scoring and synthesis -> dual-write to `LLM Research`/`LLM_Comments` plus Firestore -> Firebase-hosted interface) so the entry captures how the system eliminates manual reporting handoffs. (sources: `lukalike-website/lukalike-public/ai-analyst.html`, `llm-scoring/redesigned/scoring.js`)
- Add an `impact` or `highlights` bullet covering the Score Trinity experience: Enterprise Quality scored out of 109, Innovation & Disruption quotient tiers, Anti-Fragile shield with hover/tap reasoning, and 100+ contextual metrics (Piotroski F-Score, Altman Z-Score, interactive revenue/EPS charts). (source: `lukalike-website/lukalike-public/ai-analyst.html`)
- Capture the UI architecture (list/grid/table views, sector/industry/market-cap/score filters, favorites persistence, CSV export, universal header/sidebar/theme service, single tooltip system with keyboard support) under a `build` or `implementation_notes` field. (sources: `stock-dashboard/public/documentation/docs/index.md`, `stock-dashboard/public/documentation/docs/universal-components.md`, `stock-dashboard/public/documentation/file-structure.md`)
- Document backend engineering in `technical_notes`: wrapper/worker functions with batch vs headless safeguards, grouped scorecards, Perplexity Sonar models, SheetsFinance + Alpha Vantage ingestion, dual-write to Sheets, and the Firestore sync that prunes orphaned docs via manual JWT. (sources: `llm-scoring/redesigned/readme.md`, `llm-scoring/redesigned/config.js`, `llm-scoring/redesigned/firestore.js`)
- Extend `tags` or add a `tools` list to call out Google Apps Script, Firebase/Firestore, Perplexity, FinancialModelingPrep Cloud Functions, and the modular dashboard code. (sources: `stock-dashboard/functions/index.js`, `stock-dashboard/public/documentation/file-structure.md`)
- Consider a `tech_stack` note summarising the Firebase Functions you wrote to return live quotes and timeframe-based historical charts via FinancialModelingPrep. (source: `stock-dashboard/functions/index.js`)

# library/projects/netflix-pause.yaml
- Fold the research insight into the entry: many viewers fall asleep during streams, creating avoidable energy use. (source: `lukalike-website/lukalike-public/netflix-pause.html`)
- Expand `solution` to note the snooze detection uses the device camera plus motion/level sensors and an on-device AI model to dispatch the pause command without extra hardware. (source: `lukalike-website/lukalike-public/netflix-pause.html`)
- Add an `impact` section with the calculator outputs (per-user savings: 20.8 kg CO2, 1 tree, 52 miles; 10% of 238M subscribers -> ~495,000 tons CO2 ~107,000 cars off the road). (source: `lukalike-website/lukalike-public/netflix-pause.html`)

# library/projects/aisha.yaml
- Capture the insight that 18-30 year olds are simultaneously appreciating parental sacrifices and peaking technologically/culturally. (source: `lukalike-website/lukalike-public/aisha.html`)
- Describe the solution: AI trained on four SOS-mother interviews, Unreal Engine Metahuman avatar, free-form dialogue with emotional response, multilingual (DA/EN/AR) and sub-two-second replies. (source: `lukalike-website/lukalike-public/aisha.html`)
- Note delivery details: Louisiana Museum installation today with a planned standalone web module/AR-ready asset after the exhibition. (source: `lukalike-website/lukalike-public/aisha.html`)

# library/projects/chili-med-ild.yaml
- Enrich `solution` with campaign elements: hand-drawn flame animations, TikTok/Reels-native edits, youth-focused messaging, and cross-platform rollout of "Sæt ild til dine favoritter." (source: `lukalike-website/lukalike-public/chili-med-ild.html`)
- Reference the interactive "Set Your Spice Mood" slider and heat particle effect as experience design proof points. (source: `lukalike-website/lukalike-public/chili-med-ild.html`)
- Add deliverable notes for TikTok, YouTube, and reaction video formats to show breadth of execution. (source: `lukalike-website/lukalike-public/chili-med-ild.html`)

# library/projects/damn-good-coffee.yaml
- Clarify the problem framing (make sustainability feel like premium luxury for investors and staff) and the circularity insight. (source: `lukalike-website/lukalike-public/damn-good-coffee.html`)
- Document deliverables: Danish + English Børsen print ads, the copy platform/headline set, and the circular storytelling link from coffee grounds to bio-diesel/soap/beer. (source: `lukalike-website/lukalike-public/damn-good-coffee.html`)
- Mention the interactive Headline Lab tool that surfaces alternative headlines filtered by language/tone/humor/focus. (source: `lukalike-website/lukalike-public/damn-good-coffee.html`)

# library/projects/pfas.yaml
- Restate the insight and solution: PFAS remediation is costly, so citizens use a responsive bottle to detect contamination and crowdsource a national map. (source: `lukalike-website/lukalike-public/pfas.html`)
- Add an `impact` list (crowdsourced detection, citizen science engagement, real-time data, government collaboration). (source: `lukalike-website/lukalike-public/pfas.html`)
- Note the interactive Denmark map, bottle status UI, and stats dashboard as proof of the service design. (source: `lukalike-website/lukalike-public/pfas.html`)

# library/projects/smag.yaml
- Extend `solution` with product details: locally grown broad-bean miso bouillon, 100% natural ingredients, two-year fermentation, no additives. (source: `lukalike-website/lukalike-public/smag.html`)
- Capture interactive elements (live fermentation countdown, flavor profile explorer, staged process icons) that demonstrate the experience design. (source: `lukalike-website/lukalike-public/smag.html`)
- Reference packaging/logo/typography refresh tied to the sustainable ethos. (source: `lukalike-website/lukalike-public/smag.html`)

# library/projects/trx-motion.yaml
- Log the WHO statistics (58.6% adults under the recommended activity, 36% under 30 minutes per week) to strengthen the problem statement. (source: `lukalike-website/lukalike-public/trx-motion.html`)
- Detail the solution: campaign reframes excuses, TRX Finder App maps nearby users/spots with gamified stats, and community events/installations activate public spaces. (source: `lukalike-website/lukalike-public/trx-motion.html`)
- Add the rollout timeline (April launch, May interactive billboards, July paid reach boost, September friend-finder roll-out) to show sustained implementation. (source: `lukalike-website/lukalike-public/trx-motion.html`)

# library/projects/tuborg-copenhell.yaml
- Expand `insight`/`solution`: metal fans keep sentimental tees, so the campaign merges donated shirts into new merch while funding Copenhell's Rock Academy. (source: `lukalike-website/lukalike-public/tuborg-copenhell.html`)
- Highlight the interactive Merch Merger (pick two tees, generate fused designs) and collection touchpoints to underscore community engagement. (source: `lukalike-website/lukalike-public/tuborg-copenhell.html`)
- Document final deliverables (merged tees, commemorative wristbands, art pieces) and the charitable proceeds path. (source: `lukalike-website/lukalike-public/tuborg-copenhell.html`)

# library/projects/karen-volf.yaml
- Add `solution` detail: limited Metasnøfler NFTs unlocked with coins from physical Snøfler purchases, bridging physical and digital fan engagement. (source: `lukalike-website/lukalike-public/karen-volf.html`)
- Capture the release roadmap (initial set plus Q2/Q3/Q4 2025 drops) and the unwrap interaction. (source: `lukalike-website/lukalike-public/karen-volf.html`)
- Note packaging refresh, platform landing/shop, and social assets that support the metaverse positioning. (source: `lukalike-website/lukalike-public/karen-volf.html`)

# library/skills/skills.yaml
- Update the `ai_automation` summary/evidence to reference building a two-call Perplexity scoring pipeline with automation-safe wrappers and Firestore sync, showing depth beyond experimental play. (sources: `llm-scoring/redesigned/readme.md`, `llm-scoring/redesigned/scoring.js`, `llm-scoring/redesigned/firestore.js`)
- Add to `technology_excellence` or `rapid_prototyping` a note on architecting universal UI components, Score Trinity visualizations, and multi-view dashboards that persist preferences and accessibility states. (sources: `stock-dashboard/public/documentation/docs/index.md`, `stock-dashboard/public/documentation/docs/universal-components.md`, `stock-dashboard/public/documentation/file-structure.md`)
- Add a new `data_visualization` (or similar) skill entry highlighting the custom Score Trinity animations (quality orbital, IDQ processor, anti-fragile shield, mini sparklines) delivered in vanilla JS with theme-aware redraws. (sources: `stock-dashboard/public/documentation/docs/company.md`, `stock-dashboard/public/js/visualizations/score-visualization-engine.js`)
- Consider adding new aliases/evidence for Firebase/Firestore, Google Apps Script, and FinancialModelingPrep integrations once the AI Analyst and scoring backend notes are in place. (sources: `stock-dashboard/functions/index.js`, `stock-dashboard/public/documentation/file-structure.md`, `llm-scoring/redesigned/config.js`)

# library/identity/identity.yaml
- Add contact details surfaced on the portfolio: `luka@claudewitz.dk` plus LinkedIn, Behance, and Instagram profiles. (source: `lukalike-website/lukalike-public/footer.html`)

# library/personality/personality.yaml
- Add interests for Creative Explorer, Photography, Music Maker, Football Fan (lifelong Manchester United supporter), and Father of Two to the interests/interests_detail sections to match the human profile. (source: `lukalike-website/lukalike-public/about.html`)
- Optionally weave fatherhood and curiosity-for-new-skills into the narrative summary to reflect the "bridge becomes my path" paragraph. (source: `lukalike-website/lukalike-public/about.html`)

# library/wants/wants.yaml
- Expand the notes with the "Seeking Opportunities" statement: roles that bridge business, tech, and creative teams, apply a hands-on tech-savvy approach, and involve direct customer/colleague collaboration for real impact. (source: `lukalike-website/lukalike-public/about.html`)

# library/sources/sources.yaml
- Add repository paths for the new provenance: relevant pages under `lukalike-website/lukalike-public/`, `stock-dashboard/public/documentation/`, `stock-dashboard/functions/index.js`, and the `llm-scoring/redesigned/` scripts so every new fact has a cited source. (sources: see individual paths above)

# job-agent application (future project summary)
- Purpose: local desktop composer that drafts grounded cover letters (and future resumes) from the canonical dataset via a chat workflow, minimising copy/paste between tools. (sources: `job-agent/docs/README.md`, `job-agent/app/README.md`)
- Architecture: Tauri shell with React UI, Rust backend exposing restricted filesystem commands (`list_files`, `search_library`, `read_file`, `parse_yaml`) scoped to `library/`, plus export routines writing to `applications/`. (sources: `job-agent/app/README.md`, `job-agent/docs/README.md`)
- Retrieval/composition flow: optional Suggest Plan that browses the library, Evidence Filter (Suggested vs All, skills toggles), two-stage claims -> compose pipeline with evidence gating, optional Lukafy style pass, refine instructions. (sources: `job-agent/docs/README.md`, `job-agent/docs/LLM_INTEGRATION.md`)
- Guardrails: evidence_map citations, novelty rules, style adherence (`writing/style.yaml`), automation gating for unsupported metrics, angle/suggestion validators. (source: `job-agent/docs/LLM_INTEGRATION.md`)
- Outputs: per-session folder with JD, notes, Markdown draft, evidence_map.json, retrieval_log.json, chat.jsonl, debug.json, plus HTML exports (cover letter/resume) with asset copies and footer policy. (sources: `job-agent/docs/README.md`, `job-agent/docs/EXPORTS.md`)
- Roadmap hooks: resume data snapshot, PDF export, strengths editor, export history, voice/tactic tuning, theme customisation. (source: `job-agent/docs/README.md`)
