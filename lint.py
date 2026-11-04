#!/usr/bin/env python3
"""Lint a beat-motion page against the rules that can be checked automatically.

  python lint.py page.html

Errors break determinism or break the rules outright (exit code 1).
Warnings are judgment calls: read them, fix them, or be ready to justify them.
"""
import colorsys, re, sys

ERRORS = [
    (r"@keyframes", "CSS @keyframes: animate with pure functions of t inside seek(t) instead"),
    (r"\banimation\s*:", "CSS animation: not deterministic under frame-by-frame rendering"),
    (r"\btransition\s*:", "CSS transition: not deterministic under frame-by-frame rendering"),
    (r"setTimeout|setInterval|requestAnimationFrame", "timers/rAF: the renderer sets time, not the page"),
    (r"Date\.now|performance\.now|new Date\(", "wall-clock time: use the t passed to seek(t)"),
    (r"Math\.random", "unseeded randomness: frames would differ between renders"),
    (r"easeOutBack|easeInBack|easeOutElastic|easeInElastic|easeOutBounce|bounce|elastic|overshoot", "bouncy easing is banned: use BM.spring (critically damped) or exponential easing"),
]
WARNINGS = [
    (r"text-shadow|drop-shadow|box-shadow\s*:[^;]*0\s+0\s+\d", "glow-style shadow: glows are banned"),
    (r"(linear|radial|conic)-gradient\(", "gradient: generic gradients are banned; flat color or a purposeful ramp only"),
    (r"particle|confetti|sparkle", "particle effects are banned"),
    (r"lens.?flare|chromatic|rgb.?split|shake", "lens flare / RGB split / camera shake are banned"),
    (r"cross.?fade", "crossfades are banned: every shot should be built from the previous one"),
    (r"font-family\s*:", None),  # collected below to count typefaces
]


def hue_clusters(src):
    cols = set()
    for m in re.finditer(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b", src):
        h = m.group(1)
        if len(h) == 3: h = "".join(c * 2 for c in h)
        r, g, b = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        if max(r, g, b) - min(r, g, b) < 0.08:   # neutral (black / white / gray)
            continue
        hh, s, v = colorsys.rgb_to_hsv(r, g, b)
        cols.add(round(hh * 360))
    clusters = []
    for hue in sorted(cols):
        if not clusters or min(abs(hue - c) % 360 for c in clusters) > 25:
            clusters.append(hue)
    return clusters


def main():
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(2)
    src = open(sys.argv[1], encoding="utf-8").read()
    # drop comments so rule names in comments do not trigger
    body = re.sub(r"/\*.*?\*/|<!--.*?-->", "", src, flags=re.S)
    body = re.sub(r"(^|[^:])//[^\n]*", r"\1", body)
    errs, warns = [], []
    for pat, msg in ERRORS:
        for m in re.finditer(pat, body):
            line = body[:m.start()].count("\n") + 1
            errs.append(f"line ~{line}: {msg}  [{m.group(0)}]")
    for pat, msg in WARNINGS:
        if msg is None: continue
        for m in re.finditer(pat, body, flags=re.I):
            line = body[:m.start()].count("\n") + 1
            warns.append(f"line ~{line}: {msg}  [{m.group(0)}]")
    fams = set(re.findall(r"font-family\s*:\s*([^;}\"']+|\"[^\"]+\"|'[^']+')", body))
    named = {re.split(r",", f)[0].strip(" \"'").lower() for f in fams}
    named = {n for n in named if n and n not in ("sans-serif", "serif", "monospace", "inherit")}
    if len(named) > 1:
        warns.append(f"more than one typeface in use: {sorted(named)} (the rules allow one)")
    cl = hue_clusters(body)
    if len(cl) > 3:
        warns.append(f"{len(cl)} distinct color hues found (hue angles {cl}); the rules allow three plus black and white")
    if "window.seek" not in body and "BM.run" not in body:
        errs.append("no window.seek(t) found: the page must expose seek(t) (BM.run(draw) does this)")
    for e in errs: print("ERROR  ", e)
    for w in warns: print("WARNING", w)
    if not errs and not warns: print("clean")
    sys.exit(1 if errs else 0)


if __name__ == "__main__":
    main()
