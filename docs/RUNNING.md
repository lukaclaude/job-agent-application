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
- Keep "Grounded mode" on initially; leave language on auto‑detect

5) Generate a draft
- Compose tab → fill Company, Title, paste Job Description, add Notes (optional)
- Click "Generate Draft"
- Review Draft and Evidence Map on the right

6) Export
- Click "Export Draft" to create `applications/<title>-<company>-<YYYY-MM-DD>/`

Notes
- The model dynamically reads your `library/` via built‑in tools; nothing to upload.
- "Quick Scan" shows raw matches; the generator uses deeper reads.

Troubleshooting
- If the window stays blank, stop dev, then run `npm run build` once, then `npm run tauri:dev`.
- If you see OpenAI/network errors, check your API key in Settings and internet access.
