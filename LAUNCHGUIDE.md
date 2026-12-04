# LAUNCHGUIDE

## What it is

beat-motion: beat-synced motion graphics as MCP tools. Give an agent a brief
and it plans a beat-by-beat storyboard, generates a soundtrack locked to the
beat grid, lints the motion page against motion design rules, and renders a
60 fps MP4 with real motion blur. All on-screen text is live text, so it is
always crisp. Output loops perfectly (last frame equals first).

## What it is not

Not a template gallery and not footage. Every frame is computed from time in
code. It needs Python 3.9+, ffmpeg, and Chromium (setup script installs the
Python packages, Chromium and fonts).

## Tools

- `plan_storyboard` (free): brief in, beat-by-beat storyboard table out for
  user approval before any code.
- `lint_page` (free): flags banned techniques and non-deterministic code in a
  motion page.
- `generate_soundtrack` (free): kick on every beat, hats, sub bass, riser into
  the last full bar, impacts on scene changes; optional narration ducking.
- `render_video` (Pro): Playwright capture + ffmpeg subframe blend, 1920x1080
  or 1080x1920, 60 fps, audio muxed.
- `check_license` (free): license state.

## Setup requirements

1. `python -m pip install -r mcp/requirements.txt`
2. `bash scripts/setup.sh` (Python deps, Chromium, Inter font files)
3. ffmpeg on PATH
4. Point the MCP client at `mcp/server.py` (stdio)

## Tags

motion-graphics, video, animation, audio, rendering, youtube

## Monetization

Freemium. Storyboard, lint and soundtrack tools are free. The MP4 render tool
is Pro (license key, see mcp/licensing.py). Suggested price: $19 one-time or
$5/month.
