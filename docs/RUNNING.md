Run the Desktop App (local)

Prerequisites (macOS)
- Node.js 18+ and npm
- Rust toolchain (rustup)
- Xcode Command Line Tools (for Tauri)

1) Check/install prerequisites
- Check Node and npm:
  - node -v
  - npm -v
  - If Node < 18 or missing:
    - Option A (simple): download LTS from https://nodejs.org and install
    - Option B (Homebrew): brew install node
- Install Xcode Command Line Tools (if not already):
  - xcode-select --install
- Install Rust toolchain (rustup):
  - curl https://sh.rustup.rs -sSf | sh
  - After install, load env: source "$HOME/.cargo/env"
  - Verify: cargo --version

2) Install app dependencies
- cd app
- npm install

3) Run the app (development)
- npm run tauri:dev

4) Configure settings
- In the app: Settings → paste your OpenAI API key → Save
- Model: gpt‑5 (default). If unavailable, the app auto‑falls back to gpt‑4o (shown in the header and debug.json)
- Suggestion intensity: Subtle (default). Set Off to disable the one‑line tactic.
- Plan tone (Suggest Plan): Minimal / Guided (default) / Expressive.
- Suggest Plan strict browsing (optional): Force the first run to browse your local library via tools; otherwise, the app retries with strict only if the first pass didn’t use tools. Suggest Plan responds in the JD language (EN/DA).
- Keep "Grounded mode" on; leave language on auto‑detect

5) Initialize (optional, recommended)
- Click "Initialize" to load roles timeline, allowed tool terms, portfolio site, and style pointers into session memory

6) Suggest a plan (optional)
- Click "Suggest Plan" to have the model browse your local library and insert a short plan into Notes (focus points, suggested evidence, optional differentiator, cautions). Adjust Notes if needed.
 - The first bullet reflects your motivation/angle from Notes. The plan aims for 6–10 concise bullets; it never fabricates and may return fewer.

7) Pick allowed evidence (optional)
- Open Evidence Filter → load Suggested and/or All, then select bullets/projects/achievements and skills.
- Use "Show selected only" to review picks across tabs; Apply Filter to lock selection.

8) Generate a draft
- Click "Generate Draft" — the draft uses only your allowed evidence. Review Draft, Evidence Map, Validated Claims, and Debug on the right.
 - A progress banner shows the current stage and context (tool activity/snippets).

9) Export
- Click "Export Draft" to create `applications/<title>-<company>-<YYYY-MM-DD>/`

9) Lukafy (optional)
- Open the Lukafy modal from the Polish stage. It preserves content and citations and rewrites to your personal voice (EN/DA) using `lukafy.yaml`.
- Style goals (optional), toggles: micro‑flourish (off by default), merge similar paragraphs (on by default, max 1). Version cycling lets you step through polished variants before accepting.
- Accept updates the editor and writes the result to `output-archive/` under the session folder.

10) Export HTML (Cover Letter)
- Click "Export HTML" to produce an employer‑facing cover letter as HTML with assets.
  - Choose Template: Modern or Traditional
  - Choose Language: Auto (from JD) / EN / DA
  - Option: Open after export
- Output folder: `applications/<title>-<company>-<YYYY-MM-DD>/export/cover-letter/`
  - File name: `<Role> - <Company> - <DocType> - Luka Claudewitz.html`
  - Assets copied under `assets/`; paths are rewritten automatically
  - UI: the Export button greys during export for clear feedback
  - After export: the app offers to open the exported file in Finder

Utilities
- Reset Session: clears inputs, memory, draft, logs, and filter selections (with confirmation panel under the header).
- Refine Draft: type a short instruction to apply minimal edits without changing validated facts or footer policy.

Notes
- The model dynamically reads your `library/` via built‑in tools; nothing to upload.
- Admin/CS roles prioritize NNIT/ADmire; Copywriter roles prioritize agency creative; PM roles prioritize NNIT; operational projects are allowed for Admin/CS.

Troubleshooting
- If the window stays blank, stop dev, then run `npm run build` once, then `npm run tauri:dev`.
- If you see OpenAI/network errors, check your API key in Settings and internet access.
- If drafts are too AI‑forward for Admin/CS roles, set Suggestion intensity to Off and/or use the Evidence Filter to exclude creative/tech projects.
- If exported HTML is missing styles or images, ensure you selected a template and that the `assets/` folder exists inside `export/cover-letter/`. The app rewrites `../assets/` paths to `assets/` during export.

11) Export HTML (Resume)
- Visible only after a cover‑letter draft exists (to guide summary/angle).
- Click "Export Resume HTML" and choose:
  - Template: Modern or Traditional
  - Language: Auto (from JD) / EN / DA
  - Click "Generate Summary" to fetch two short summary paragraphs (uses the selected language); edit if desired
  - Options: Include strengths (default on); Include technical skills (Modern only); Overwrite if file exists
- Output folder: `applications/<title>-<company>-<YYYY-MM-DD>/export/resume/`
  - File name: `<Role> - <Company> - Resume|CV - Luka Claudewitz.html`
  - Assets copied under `assets/`; paths are rewritten automatically
  - UI: "Generate Summary" and "Export Resume" show a spinner and disable while working
  - After export: the app offers to open the exported file in Finder

Editor History
- Undo/Redo buttons in the header step through accepted changes (Lukafy/Refine/manual). History persists during the session and clears on Reset Session; accepted versions are archived under `output-archive/`.
