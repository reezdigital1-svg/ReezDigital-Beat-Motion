#!/usr/bin/env python3
"""Render a window.seek(t) HTML page to MP4 with real motion blur.

Each output frame is the average of N subframes (ffmpeg tmix), then the audio is muxed in.

  python render.py page.html out.mp4 --duration 15 --fps 60 --sub 3 --audio audio.wav
  python render.py page.html out.mp4 --duration 15 --size 1080x1920      # YouTube Shorts

Long renders: run detached so they survive the end of a tool call, and re-run the same
command to resume (existing frames are skipped):
  setsid nohup python render.py ... > render.log 2>&1 < /dev/null &
"""
import argparse, os, subprocess, sys, time
from multiprocessing import Pool


def parse_size(s):
    w, h = s.lower().split("x")
    return int(w), int(h)


def worker(job):
    html, size, frames_dir, items, quality = job
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--disable-gpu", "--font-render-hinting=none"])
        pg = b.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=1)
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("file://" + os.path.abspath(html))
        pg.wait_for_function("window.__ready===true", timeout=60000)
        for idx, t in items:
            path = os.path.join(frames_dir, f"{idx:06d}.jpg")
            if os.path.exists(path):
                continue
            pg.evaluate(f"seek({t!r})")
            pg.screenshot(path=path, type="jpeg", quality=quality)
        b.close()
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html"); ap.add_argument("out")
    ap.add_argument("--duration", type=float, required=True, help="seconds")
    ap.add_argument("--fps", type=int, default=60)
    ap.add_argument("--sub", type=int, default=3, help="subframes per frame for motion blur (1 = off)")
    ap.add_argument("--shutter", type=float, default=0.5, help="fraction of a frame the shutter stays open")
    ap.add_argument("--size", default="1920x1080")
    ap.add_argument("--audio", default=None)
    ap.add_argument("--workers", type=int, default=1)
    ap.add_argument("--quality", type=int, default=95, help="jpeg quality of captured frames")
    ap.add_argument("--frames-dir", default="frames")
    ap.add_argument("--crf", type=int, default=16)
    a = ap.parse_args()

    size = parse_size(a.size)
    os.makedirs(a.frames_dir, exist_ok=True)
    n_frames = round(a.duration * a.fps)
    items = []
    for i in range(n_frames):
        for j in range(a.sub):
            t = i / a.fps + (j / a.sub) * (a.shutter / a.fps)
            items.append((i * a.sub + j, t))
    chunks = [items[k::a.workers] for k in range(a.workers)]
    t0 = time.time()
    print(f"capturing {len(items)} subframes ({n_frames} frames x {a.sub}) at {size[0]}x{size[1]}", flush=True)
    if a.workers == 1:
        errs = [worker((a.html, size, a.frames_dir, items, a.quality))]
    else:
        with Pool(a.workers) as pool:
            errs = pool.map(worker, [(a.html, size, a.frames_dir, c, a.quality) for c in chunks])
    flat = [e for el in errs for e in el]
    if flat:
        print("PAGE ERRORS:", *flat[:5], sep="\n  ")
        sys.exit(1)
    print(f"capture done in {time.time() - t0:.0f}s; encoding", flush=True)

    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(a.fps * a.sub), "-i", os.path.join(a.frames_dir, "%06d.jpg")]
    if a.audio:
        cmd += ["-i", a.audio]
    if a.sub > 1:
        w = " ".join(["1"] * a.sub)
        vf = f"tmix=frames={a.sub}:weights='{w}',select='not(mod(n+1\\,{a.sub}))',setpts=N/({a.fps}*TB)"
        cmd += ["-vf", vf]
    cmd += ["-r", str(a.fps), "-c:v", "libx264", "-preset", "slow", "-crf", str(a.crf), "-pix_fmt", "yuv420p"]
    if a.audio:
        cmd += ["-c:a", "aac", "-b:a", "192k", "-shortest"]
    cmd += ["-movflags", "+faststart", a.out]
    subprocess.run(cmd, check=True)
    print("wrote", a.out)


if __name__ == "__main__":
    main()
