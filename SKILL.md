---
name: beat-motion
description: Build beat-synced motion graphics from code (an HTML page driven by window.seek(t), rendered to MP4 at 60fps with real motion blur, with a soundtrack generated in code). Use this whenever the user wants a motion graphic, kinetic typography video, animated product teaser, SaaS or app demo video, showreel, explainer, or a YouTube video or Short made from code instead of footage, even if they never mention HTML, beats, 120 BPM or rules. Also use it when they ask to make a video "viral", "cinematic" or "like the Prompt Motion templates".
---

# beat-motion

Turns an idea into a short, tightly choreographed motion graphic: one HTML file, every frame computed
from time, rendered to MP4, with audio locked to a beat grid. All on-screen text is live text, so it is
always crisp and never garbled the way generated-video text can be.

The rules come from the showreel template published at prompt-motion.com/templates/showreel (paraphrased
in `references/rules.md`). This skill packages them as a repeatable pipeline.

## Workflow (follow in order)

1. **Concept and storyboard first, before any code.** State the concept in one line. Convert the duration
   into bars at the chosen BPM (default 120: one beat is 0.5 s, one bar is 2 s, 15 s is 7.5 bars). Write a
   beat-by-beat table using `references/storyboard.md`. For every shot say what it is built *from* in the
   previous shot. Show the table to the user, then build without further questions unless something
   essential is missing (topic, source facts, brand colors, format).
2. **Collect true content.** Use only numbers and claims that come from the user, a page they pointed
   to, or something you fetched. Never invent statistics, testimonials or product features. If you use
   illustrative values, label them on screen as sample data. If brand colors are not known, say so and use
   the confirmed ones plus one clearly named accent.
3. **Set up.** Run `bash scripts/setup.sh <project-dir>` once (Python packages, Chromium, Inter font
   files). Copy `assets/engine.js` and `assets/template.html` into the project.
4. **Build the page.** Edit the template into the storyboard. Everything is a pure function of `t` inside
   `draw(t)`. Schedule in beats via `BM.clock(bpm)`. Move things with `BM.expOut`, `BM.expInOut` or
   `BM.spring` (critically damped, no overshoot). Pick the page size: 1920x1080 for standard video,
   1080x1920 for Shorts. Lay out from `innerWidth` and `innerHeight` so both work.
5. **Lint.** `python scripts/lint.py page.html`. Fix every error. Treat warnings as questions to answer.
6. **Audio.** `python scripts/audio.py --bpm 120 --duration D --hits <scene-change seconds> --out audio.wav`.
   Put a hit on every scene change that you scheduled on a beat. Use `--voice narration.wav` if there is
   narration; the music ducks under it.
7. **Review before rendering.** `python scripts/contact_sheet.py page.html --duration D --out sheet.png`,
   then look at the sheet. Check one frame per beat for clutter, overlap, unreadable text, anything off
   the beat, and that the last frame matches the first so the video loops. Fix and repeat.
8. **Render.** `python scripts/render.py page.html out.mp4 --duration D --fps 60 --sub 3 --audio audio.wav`.
   Long renders: run detached (`setsid nohup ... &`) and re-run the same command to resume.
9. **Check the file.** Confirm duration, resolution and that audio is present (`ffprobe`), and view two or
   three frames extracted from the finished MP4, not only from the browser.
10. **Deliver.** Give the user the MP4 and, for YouTube, the title, description and tags from
    `references/youtube.md`. Be honest about what is unverified.

## Hard rules (details and reasoning in references/rules.md)

- One concept, named in one line. Every shot is built from the previous one: no cuts, no crossfades.
- One typeface. At most three colors plus black and white. One camera language.
- Something moves on every beat. The first bar is the hook; the last full bar is the strongest moment;
  the last frame equals the first so the video loops.
- Nothing holds still longer than half a second.
- Banned: particle bursts, glows, lens flares, camera shake, RGB split, crossfades, generic gradients,
  bouncy easing.
- Deterministic page: no timers, no CSS animation or transitions, no wall-clock time, no unseeded
  randomness. Only `window.seek(t)`.
- Fast moves get motion blur: the renderer blends subframes; add `BM.blur` only for extreme speed.
- Mix techniques across the video in roughly equal time: kinetic type, shape morph, 2D-to-3D move,
  data or UI, and a closing title.

## Longer videos

The rules are written for about 15 seconds. For 30 to 60 seconds keep the same grammar and scale the
structure: plan in 8-bar acts (16 s at 120 BPM), give each act its own hook beat and strongest beat, and
keep every transition flowing from the previous shot. Never pad with holds.

## Pitfalls

- The fonts must exist as local files; the sandbox usually has no internet. `setup.sh` copies Inter.
- Glyphs missing from the font (for example some arrows and check marks) fall back to another font and look
  inconsistent. Draw them as inline SVG.
- `--sub 3` at 60 fps means three captures per frame: a 15 s video is 2,700 captures. Expect minutes,
  not seconds.
- At 30 fps the blended subframes show as visible ghost copies on very fast moves. Use 60 fps, and raise
  `--sub` to 5 for extreme moves.
- Do not promise views. No one can guarantee a video goes viral; see `references/youtube.md`.
