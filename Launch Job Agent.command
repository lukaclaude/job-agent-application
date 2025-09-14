#!/bin/bash
# Double-clickable launcher for the Job Agent (dev mode)
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR/app" || exit 1
echo "Launching Tauri dev server..."
npm run tauri:dev

