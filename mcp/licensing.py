"""License gating for the paid tools of the beat-motion MCP server.

Free tools run without any license. The paid render tool checks for one here.

Two ways a license is recognized:

1. Marketplace license keys (used when listing on MCP Marketplace): set
   BEAT_MOTION_LICENSE_API to the marketplace license-verification endpoint and
   buyers' keys arrive in BEAT_MOTION_LICENSE_KEY. The key is verified against
   the endpoint and cached for 24 hours.

2. Direct sales: set BEAT_MOTION_LICENSE_KEY to a key you issued yourself and
   leave BEAT_MOTION_LICENSE_API unset. With no API configured, a non-empty key
   unlocks the paid tools (suitable for direct sales or testing).

Before listing a paid tier, wire the official license SDK from the
marketplace's creator docs into verify_remote(); the call signature matches
the SDK's check(key) pattern.
"""
import json
import os
import time
import urllib.request
from pathlib import Path

CACHE = Path.home() / ".cache" / "beat-motion-license.json"
CACHE_TTL = 24 * 3600


def _api() -> str:
    return os.environ.get("BEAT_MOTION_LICENSE_API", "").strip()


def _key() -> str:
    return os.environ.get("BEAT_MOTION_LICENSE_KEY", "").strip()


def _cached_ok() -> bool:
    try:
        data = json.loads(CACHE.read_text())
        return data.get("ok") is True and time.time() - data.get("ts", 0) < CACHE_TTL
    except Exception:
        return False


def _write_cache(ok: bool) -> None:
    try:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps({"ok": ok, "ts": time.time()}))
    except Exception:
        pass


def verify_remote(key: str, api: str) -> bool:
    """Verify a key against the marketplace license API. Returns False on any
    failure; callers fall back to cached results so offline starts still work.
    Replace the body with the official SDK call when wiring the marketplace SDK.
    """
    try:
        req = urllib.request.Request(
            api,
            data=json.dumps({"key": key}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            body = json.loads(resp.read().decode())
            ok = bool(body.get("valid", body.get("ok", False)))
            _write_cache(ok)
            return ok
    except Exception:
        return False


def is_pro() -> bool:
    key = _key()
    if not key:
        return False
    api = _api()
    if not api:
        return True
    if _cached_ok():
        return True
    return verify_remote(key, api)


def license_status() -> str:
    if _api():
        return "Set BEAT_MOTION_LICENSE_API and BEAT_MOTION_LICENSE_KEY (marketplace mode)."
    return "Set BEAT_MOTION_LICENSE_KEY to your license key (direct mode)."
