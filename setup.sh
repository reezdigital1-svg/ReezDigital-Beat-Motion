#!/usr/bin/env bash
# One-time setup: Python deps, Chromium for Playwright, and the Inter font files.
# Usage: bash setup.sh [project-dir]     (fonts are copied to <project-dir>/fonts)
set -e
DIR="${1:-.}"
mkdir -p "$DIR/fonts"
python3 -m pip install -q playwright numpy scipy pillow soundfile --break-system-packages 2>/dev/null || python3 -m pip install -q playwright numpy scipy pillow soundfile
python3 - <<'PY'
from playwright.sync_api import sync_playwright
try:
    with sync_playwright() as p:
        p.chromium.launch().close()
    print("chromium: ok")
except Exception:
    import subprocess; subprocess.run(["python3", "-m", "playwright", "install", "chromium"], check=True)
PY
command -v ffmpeg >/dev/null || { echo "ffmpeg is required (apt install ffmpeg / brew install ffmpeg)"; exit 1; }
TMP="$(mktemp -d)"; (cd "$TMP" && npm init -y >/dev/null 2>&1 && npm i @fontsource/inter >/dev/null 2>&1)
for w in 400 600 800; do cp "$TMP/node_modules/@fontsource/inter/files/inter-latin-$w-normal.woff2" "$DIR/fonts/"; done
echo "fonts copied to $DIR/fonts"
