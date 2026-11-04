# beat-motion

A skill for making **beat-synced motion graphics from code**: one HTML page driven by `window.seek(t)`,
rendered to MP4 at 60 fps with real motion blur, and a soundtrack generated in code and locked to the beat.
All on-screen text is live text, so it is always crisp.

Works as a skill in Claude (claude.ai, Claude Code) and the scripts also work on their own.

## What is inside

```
beat-motion/
  SKILL.md                 the workflow Claude follows
  assets/engine.js         pure-function easing, no-bounce springs, beat clock, motion blur helper
  assets/template.html     8 s starter that loops (type -> morph -> card -> data -> title)
  scripts/setup.sh         installs Python deps, Chromium, Inter font files
  scripts/lint.py          flags banned techniques and non-deterministic code
  scripts/audio.py         kick/hat/bass/riser/impacts on a beat grid, optional narration ducking
  scripts/contact_sheet.py one frame per beat in a labelled sheet, for review before rendering
  scripts/render.py        headless Chromium capture + ffmpeg subframe blend + audio mux
  references/              rules (with reasons), storyboard template, YouTube delivery notes
```

## Requirements

Python 3.9+, ffmpeg, Node/npm (only to fetch the Inter font files), and the packages installed by
`scripts/setup.sh` (playwright, numpy, scipy, pillow, soundfile).

## Quick start (no AI needed)

```bash
mkdir my-video && cd my-video
cp ../beat-motion/assets/engine.js ../beat-motion/assets/template.html .
bash ../beat-motion/scripts/setup.sh .
python ../beat-motion/scripts/lint.py template.html
python ../beat-motion/scripts/audio.py --bpm 120 --duration 8 --hits 2,3,4,6.5 --out audio.wav
python ../beat-motion/scripts/contact_sheet.py template.html --duration 8 --out sheet.png
python ../beat-motion/scripts/render.py template.html out.mp4 --duration 8 --fps 60 --sub 3 --audio audio.wav
# YouTube Shorts: add --size 1080x1920 to contact_sheet.py and render.py
```

## Install as a Claude skill

- **Claude Code:** copy the `beat-motion` folder to `~/.claude/skills/` (or a project's `.claude/skills/`).
- **claude.ai:** zip the `beat-motion` folder (the folder itself at the top of the zip) and upload it under
  Settings, Capabilities, Skills.

Then ask for a motion graphic, for example: "Make a 15-second kinetic-type Short about <your topic>".

## Credit and license

The rules in `references/rules.md` are a paraphrase of the showreel template published at
https://prompt-motion.com/templates/showreel. The original prompt belongs to Prompt Motion; this repository
contains no copy of it. Code is released under the MIT license (see `LICENSE`).

## Honest limits

- It cannot guarantee views. It makes videos that follow good short-form craft; the topic and your
  channel decide the rest.
- Rendering uses one browser by default; use `--workers N` on a multi-core machine.
