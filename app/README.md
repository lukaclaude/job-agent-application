Job Application Composer App (Tauri + React)

This is the desktop app that drafts grounded, tailored cover letters from the `library/` dataset via a chat‑style interface.

Status: scaffolded. Build steps will be added once dependencies are installed.

Structure
- React (UI) under `app/src`.
- Tauri (Rust backend) under `app/src-tauri`.

Key Commands (to be wired)
- `list_files`, `search_library`, `read_file`, `parse_yaml` — restricted to `../library/`.
- Export to `../applications/` with the agreed naming scheme.

Note: You’ll need Rust and Node toolchains to build/run this app locally. We’ll add exact steps later.

