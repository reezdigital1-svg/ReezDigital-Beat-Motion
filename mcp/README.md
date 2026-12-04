# beat-motion MCP server

Wraps the beat-motion pipeline as MCP tools so an AI agent can produce a full
beat-synced motion graphics video: storyboard, soundtrack, lint, and a 60 fps
MP4 render with real motion blur.

## Tools

| Tool | What it does | Tier |
|---|---|---|
| `plan_storyboard` | Turns a brief into a beat-by-beat storyboard table | Free |
| `lint_page` | Checks a motion page against the design rules | Free |
| `generate_soundtrack` | Beat-locked WAV: kick, hats, bass, riser, impacts | Free |
| `render_video` | Renders the final MP4 (Playwright + ffmpeg) | Pro |
| `check_license` | Shows the current license state | Free |

## Setup

```bash
python -m pip install -r mcp/requirements.txt
bash scripts/setup.sh          # Chromium + Inter fonts + ffmpeg check
python mcp/server.py           # stdio MCP server
```

## Client config (Claude Desktop / Claude Code / Cursor)

```json
{
  "mcpServers": {
    "beat-motion": {
      "command": "python3",
      "args": ["/path/to/beat-motion/mcp/server.py"]
    }
  }
}
```

## Licensing

Free tools need nothing. The `render_video` tool is gated in
`mcp/licensing.py`:

- **Marketplace mode** (MCP Marketplace): set `BEAT_MOTION_LICENSE_API` to the
  marketplace verification endpoint; buyers' keys arrive in
  `BEAT_MOTION_LICENSE_KEY`. Keys are verified and cached for 24 h.
- **Direct mode**: set `BEAT_MOTION_LICENSE_KEY` to a key you issued; no API
  needed.

Wire the marketplace's official license-key SDK into `verify_remote()` before
switching on the paid tier.
