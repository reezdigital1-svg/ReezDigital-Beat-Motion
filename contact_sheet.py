#!/usr/bin/env python3
"""Render one frame per beat and tile them into a labelled contact sheet.

  python contact_sheet.py page.html --bpm 120 --duration 15 --out sheet.png

Look at the sheet before the full render: fix anything cluttered, off the beat,
overlapping or hard to read. Use --every 2 to sample every second beat, and
--chunk 12 to split a long video into several sheets.
"""
import argparse, os
from PIL import Image, ImageDraw, ImageFont


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--bpm", type=float, default=120)
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--cols", type=int, default=4)
    ap.add_argument("--thumb", type=int, default=480, help="thumbnail width in px")
    ap.add_argument("--every", type=int, default=1, help="sample every Nth beat")
    ap.add_argument("--chunk", type=int, default=20, help="beats per sheet")
    ap.add_argument("--out", default="sheet.png")
    a = ap.parse_args()

    from playwright.sync_api import sync_playwright
    w, h = [int(x) for x in a.size.lower().split("x")]
    beat = 60 / a.bpm
    times = []
    n = 0
    while n * beat < a.duration - 1e-6:
        times.append((n, n * beat)); n += a.every
    # also the very last frame: it should match the first so the video loops
    times.append(("end", a.duration - 1 / 60))

    tw = a.thumb; th = round(tw * h / w)
    shots = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--disable-gpu", "--font-render-hinting=none"])
        pg = b.new_page(viewport={"width": w, "height": h})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://" + os.path.abspath(a.html))
        pg.wait_for_function("window.__ready===true", timeout=60000)
        for label, t in times:
            pg.evaluate(f"seek({t!r})")
            png = pg.screenshot(type="png")
            import io
            im = Image.open(io.BytesIO(png)).convert("RGB").resize((tw, th), Image.LANCZOS)
            shots.append((label, t, im))
        b.close()
    if errs:
        print("PAGE ERRORS:", *errs[:5], sep="\n  ")

    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
    except Exception:
        font = ImageFont.load_default()
    base, ext = os.path.splitext(a.out)
    pages = [shots[i:i + a.chunk] for i in range(0, len(shots), a.chunk)]
    for pi, page in enumerate(pages):
        rows = (len(page) + a.cols - 1) // a.cols
        sheet = Image.new("RGB", (a.cols * tw, rows * (th + 26)), (20, 20, 24))
        d = ImageDraw.Draw(sheet)
        for k, (label, t, im) in enumerate(page):
            x = (k % a.cols) * tw; y = (k // a.cols) * (th + 26)
            sheet.paste(im, (x, y + 26))
            d.text((x + 6, y + 3), f"beat {label}  t={t:.2f}s", fill=(255, 255, 255), font=font)
        out = a.out if len(pages) == 1 else f"{base}_{pi + 1}{ext}"
        sheet.save(out); print("wrote", out)


if __name__ == "__main__":
    main()
