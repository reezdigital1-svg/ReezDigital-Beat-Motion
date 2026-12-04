#!/usr/bin/env python3
"""beat-motion MCP server.

Exposes the beat-motion motion graphics pipeline as MCP tools so an AI agent
can plan a storyboard, generate a beat-locked soundtrack, lint a motion page,
and render the final MP4.

Run:  python -m pip install -r mcp/requirements.txt
      python mcp/server.py
"""
import asyncio
import os
import subprocess
import sys
from pathlib import Path

try:
    from mcp.server.fastmcp import FastMCP as Server
except ImportError:
    from mcp.server.mcpserver import MCPServer as Server

from licensing import is_pro, license_status

ROOT = Path(__file__).resolve().parent.parent
SCRIPTS = ROOT / "scripts" if (ROOT / "scripts" / "lint.py").exists() else ROOT

mcp = Server(
    "beat-motion",
    instructions=(
        "Beat-synced motion graphics from code. Plan a storyboard first with "
        "plan_storyboard, build an HTML page exposing window.seek(t) using "
        "assets/engine.js and assets/template.html, lint it with lint_page, "
        "generate audio with generate_soundtrack, then render_video."
    ),
)

TECHNIQUES = ["kinetic type", "shape morph", "2D to 3D", "data / UI"]


def _run(args: list[str], timeout: int = 3600) -> tuple[int, str]:
    try:
        proc = subprocess.run(
            args, cwd=str(ROOT), capture_output=True, text=True, timeout=timeout
        )
        out = (proc.stdout or "") + (proc.stderr or "")
        return proc.returncode, out.strip()
    except subprocess.TimeoutExpired:
        return 1, f"timed out after {timeout}s"
    except FileNotFoundError as e:
        return 1, f"missing dependency: {e}"


def _fmt_beats(duration: float, bpm: float) -> list[tuple[int, float, float]]:
    beat = 60.0 / bpm
    rows = []
    n = 0
    while n * beat < duration - 1e-6:
        rows.append((n, n * beat, beat))
        n += 1
    return rows


@mcp.tool()
async def plan_storyboard(
    brief: str,
    duration: float = 15.0,
    bpm: float = 120.0,
    format: str = "16:9",
) -> str:
    """Plan a beat-by-beat storyboard for a motion graphic. Returns a markdown
    table the agent fills in and shows to the user before building.

    brief: one-line concept for the video.
    duration: seconds (snapped to whole bars at the given BPM).
    bpm: beats per minute, default 120.
    format: "16:9" (1920x1080) or "9:16" (1080x1920 Shorts).
    """
    beat = 60.0 / bpm
    bar = beat * 4
    bars = max(1, round(duration / bar))
    dur = bars * bar
    size = "1080x1920" if format.startswith("9") else "1920x1080"
    lines = [
        f"# Storyboard: {brief.strip() or 'Untitled'}",
        "",
        f"- Format: {format} {size}, 60 fps",
        f"- Duration: {dur:g}s = {bars} bars at {bpm:g} BPM (beat {beat:g}s, bar {bar:g}s)",
        "- Palette: background, one accent, white (add a third color only if needed)",
        "- Typeface: one only. Hierarchy from size and weight.",
        "",
        "| Bar | Seconds | Technique | What happens on the beats (1 to 4) | Built from |",
        "|---|---|---|---|---|",
    ]
    for b in range(bars):
        t0 = b * bar
        t1 = t0 + bar
        role = "hook" if b == 0 else ("strongest moment" if b == bars - 1 else TECHNIQUES[b % len(TECHNIQUES)])
        lines.append(f"| {b + 1} ({role}) | {t0:g} to {t1:g} | ... | b1 ..., b2 ..., b3 ..., b4 ... | ... |")
    lines.append(f"| end half-bar | {dur:g} to {dur + bar / 2:g} | closing title, returns to the first frame | ... | all of it |")
    lines += [
        "",
        "**Loop check:** frame 0 and the last frame must be the same element.",
        "**Audio:** kick every beat, riser into the last full bar, impacts at every scene change.",
        "",
        "Fill the ... cells, show this table to the user, then build the page from",
        "assets/template.html with every move a pure function of t inside draw(t).",
    ]
    return "\n".join(lines)


@mcp.tool()
async def lint_page(page: str) -> str:
    """Lint a beat-motion HTML page against the motion design rules.
    page: path to the HTML file, relative to the repo root or absolute.
    Returns linter output. Errors must be fixed; warnings are judgment calls.
    """
    p = Path(page)
    if not p.is_absolute():
        p = ROOT / page
    if not p.exists():
        return f"error: page not found: {p}"
    code, out = _run([sys.executable, str(SCRIPTS / "lint.py"), str(p)], timeout=120)
    return out or ("clean" if code == 0 else f"linter exited {code}")


@mcp.tool()
async def generate_soundtrack(
    duration: float,
    bpm: float = 120.0,
    hits: str = "",
    out: str = "audio.wav",
    voice: str = "",
) -> str:
    """Generate a beat-locked soundtrack WAV (kick, hats, bass, riser, impacts).

    duration: seconds. bpm: beats per minute. hits: comma-separated seconds for
    scene-change impacts. out: output WAV path. voice: optional narration WAV;
    the music ducks under it.
    """
    args = [sys.executable, str(SCRIPTS / "audio.py"), "--bpm", str(bpm),
            "--duration", str(duration), "--out", out]
    if hits:
        args += ["--hits", hits]
    if voice:
        args += ["--voice", voice]
    code, msg = _run(args, timeout=300)
    return f"exit {code}\n{msg}" if code else msg or f"wrote {out}"


@mcp.tool()
async def render_video(
    page: str,
    out: str = "out.mp4",
    duration: float = 15.0,
    fps: int = 60,
    sub: int = 3,
    size: str = "1920x1080",
    audio: str = "",
) -> str:
    """Render a window.seek(t) HTML page to MP4 with real motion blur.

    page: HTML file path. duration: seconds. fps: output frame rate (60 recommended).
    sub: subframes per frame for motion blur. size: WxH. audio: optional WAV to mux.
    Requires a Pro license (see license_status).
    """
    if not is_pro():
        return (
            "render_video requires a Pro license. "
            + license_status()
            + "\nFree tools (plan_storyboard, lint_page, generate_soundtrack) need no license."
        )
    p = Path(page)
    if not p.is_absolute():
        p = ROOT / page
    if not p.exists():
        return f"error: page not found: {p}"
    args = [sys.executable, str(SCRIPTS / "render.py"), str(p), out,
            "--duration", str(duration), "--fps", str(fps), "--sub", str(sub), "--size", size]
    if audio:
        args += ["--audio", audio]
    code, msg = _run(args, timeout=7200)
    return f"exit {code}\n{msg}" if code else msg or f"wrote {out}"


@mcp.tool()
async def check_license() -> str:
    """Show the current license state for the paid tools."""
    if is_pro():
        return "Pro license: active. render_video is unlocked."
    return "Pro license: not active. " + license_status()


if __name__ == "__main__":
    mcp.run()
