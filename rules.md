# The rules, with reasons

These are paraphrased from the showreel template at https://prompt-motion.com/templates/showreel
(the original prompt belongs to Prompt Motion; this file restates the ideas in my own words).

## Structure

| Rule | Why |
|---|---|
| Name one concept in one line before building. | A single idea gives every shot a reason to exist and keeps the video coherent. |
| Every shot is built from the previous shot (a shape becomes a letter, a letter becomes a card). | Continuity reads as one object evolving, which is what makes motion graphics feel designed. |
| Show a beat-by-beat storyboard first. | Cheap to fix on paper; expensive to fix after rendering. |
| Bar 1 is the hook. The last full bar is the strongest moment. | Viewers decide in the first second; the end is what they remember. |
| The final frame equals the first frame so the video loops. | Looping raises rewatches on short-form platforms and removes the dead "ending". |
| Mix techniques in roughly equal time: kinetic type, shape morph, 2D to 3D, data or UI, closing title. | Variety keeps attention without breaking the one-concept rule. |

## Look

- **One typeface.** Hierarchy comes from size and weight, not a second font.
- **Three colors plus black and white, at most.** A tight palette reads as intentional.
- **One camera language.** If the camera pushes in, it always pushes in.
- **Banned:** particle bursts, glows, lens flares, camera shake, RGB split, crossfades, generic gradients,
  bouncy easing. They are the signature of templated, low-effort motion.
- **No holds longer than 0.5 s.** If an element has nothing left to do, it drifts, scales or leaves.

## Timing and motion

- Default 120 BPM: beat = 0.5 s, bar = 2 s. Something happens on every beat.
- Easing is exponential or a critically damped spring (fast start, soft landing, no overshoot).
- Real motion blur: capture several subframes per frame and blend them. At 60 fps with 3 subframes the
  result looks like a camera, not a screen recording.
- Draw speed-dependent blur on top (`BM.blur`) only for extreme moves.

## Audio

- Build the soundtrack in code so it can be locked to the beat grid: a kick on every beat, a riser into the
  last full bar, an impact on each scene change.
- Duck the music under narration when there is a voice.

## Engineering

- One HTML file exposing `window.seek(t)`. The renderer sets `t`; the page never keeps its own clock.
- No timers, CSS animation or transitions, wall-clock time or unseeded randomness.
- Render by capturing frames with a headless browser and encoding with ffmpeg.
- Before the full render, view one frame per beat.

## Content honesty (added by this skill)

- Only use facts you were given or fetched. Label illustrative numbers as sample data.
- Do not claim performance ("go viral", "double your leads") unless the source material says so.
