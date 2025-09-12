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
- Keep "Grounded mode" on; leave language on auto‑detect

5) Initialize (optional, recommended)
- Click "Initialize" to load roles timeline, allowed tool terms, portfolio site, and style pointers into session memory

6) Generate a draft
- Compose tab → fill Company, Title, paste Job Description, add Notes (optional)
- Click "Generate Draft"
- Review Draft, Evidence Map, Validated Claims, and Debug on the right

7) Export
- Click "Export Draft" to create `applications/<title>-<company>-<YYYY-MM-DD>/`

Notes
- The model dynamically reads your `library/` via built‑in tools; nothing to upload.
- "Quick Scan" shows raw matches; the generator uses deeper reads with category weighting.
- Admin/CS roles will prioritize NNIT/ADmire; Copywriter roles will prioritize agency creative; PM roles prioritize NNIT.

Troubleshooting
- If the window stays blank, stop dev, then run `npm run build` once, then `npm run tauri:dev`.
- If you see OpenAI/network errors, check your API key in Settings and internet access.
- If drafts are too AI‑forward for Admin/CS roles, set Suggestion intensity to Off and try again.
