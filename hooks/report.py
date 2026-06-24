"""
Claude Code -> J.A.R.V.I.S. bridge
==================================
Claude Code runs this script on each hook event, passing event JSON on
stdin. We translate it into a HUD event and POST it to the local server.

It is intentionally fire-and-forget: it never blocks Claude, swallows all
errors, and always exits 0 so a stopped HUD server can't break your session.

Wire it up by adding the hooks in jarvis-hooks.json to your Claude Code
settings (see README.md).
"""

import json
import os
import sys
import urllib.request

PORT = os.environ.get("JARVIS_PORT", "4321")
URL = f"http://127.0.0.1:{PORT}/event"


def post(event):
    try:
        data = json.dumps(event).encode("utf-8")
        req = urllib.request.Request(
            URL, data=data, headers={"Content-Type": "application/json"}
        )
        # Short timeout: if the HUD server is off, never make Claude wait.
        urllib.request.urlopen(req, timeout=0.35).read()
    except Exception:
        pass  # HUD not running? no problem — stay invisible.


def summarize_input(tool, ti):
    """Make a short, human detail line from a tool's input."""
    if not isinstance(ti, dict):
        return ""
    if tool in ("Bash", "PowerShell"):
        return "$ " + str(ti.get("command", ""))[:200]
    if tool in ("Read", "Edit", "Write", "MultiEdit", "NotebookEdit"):
        return ""  # file shown in title
    if tool in ("Grep",):
        return "pattern: " + str(ti.get("pattern", ""))[:120]
    if tool in ("Glob",):
        return str(ti.get("pattern", ""))[:120]
    if tool in ("WebFetch", "WebSearch"):
        return str(ti.get("url") or ti.get("query") or "")[:160]
    if tool in ("Task", "Agent"):
        return str(ti.get("description") or ti.get("prompt", ""))[:160]
    if tool == "TodoWrite":
        todos = ti.get("todos", [])
        return f"{len(todos)} item(s) on the plan"
    # generic fallback
    return json.dumps(ti)[:160]


def file_of(ti):
    if isinstance(ti, dict):
        return ti.get("file_path") or ti.get("path") or ti.get("notebook_path")
    return None


def main():
    # Read stdin as raw bytes and decode with utf-8-sig so we correctly
    # handle a UTF-8 BOM and any Unicode regardless of the console codepage.
    try:
        raw = sys.stdin.buffer.read().decode("utf-8-sig", errors="replace")
    except Exception:
        raw = ""
    raw = raw.strip()
    try:
        d = json.loads(raw or "{}")
    except Exception:
        d = {}

    hook = d.get("hook_event_name") or (sys.argv[1] if len(sys.argv) > 1 else "")
    sid = (d.get("session_id") or "")[:8]

    if hook == "UserPromptSubmit":
        post({"type": "prompt", "text": str(d.get("prompt", ""))[:300], "sid": sid})

    elif hook == "PreToolUse":
        tool = d.get("tool_name", "tool")
        ti = d.get("tool_input", {})
        post({
            "type": "tool", "phase": "start", "tool": tool,
            "file": file_of(ti), "detail": summarize_input(tool, ti),
            "status": "running", "sid": sid,
        })

    elif hook == "PostToolUse":
        tool = d.get("tool_name", "tool")
        ti = d.get("tool_input", {})
        resp = d.get("tool_response", {})
        is_err = False
        if isinstance(resp, dict):
            is_err = bool(resp.get("error")) or resp.get("is_error") is True
        post({
            "type": "tool", "phase": "end", "tool": tool,
            "file": file_of(ti), "detail": summarize_input(tool, ti),
            "status": "error" if is_err else "ok", "sid": sid,
        })

    elif hook == "Notification":
        post({"type": "system", "message": str(d.get("message", ""))[:200], "sid": sid})

    elif hook == "Stop":
        post({"type": "response", "text": "Returned control. Standing by.", "sid": sid})

    sys.exit(0)


if __name__ == "__main__":
    main()
