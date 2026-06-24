"""
Push a simulated coding session to the HUD so you can see it come alive
without wiring up Claude Code. Run `python demo.py` while server.py is up.
"""

import json
import os
import sys
import time
import urllib.request

PORT = os.environ.get("JARVIS_PORT", "4321")
URL = f"http://127.0.0.1:{PORT}/event"

SESSION = [
    {"type": "prompt", "text": "Add a dark-mode toggle to the settings page"},
    {"type": "thinking", "text": "Locating the settings component and theme context…"},
    {"type": "tool", "tool": "Glob", "detail": "src/**/Settings*.tsx", "title": "<b>Scanning</b> for the settings page"},
    {"type": "tool", "tool": "Read", "file": "src/pages/Settings.tsx", "title": "<b>Reading</b> <b>Settings.tsx</b>"},
    {"type": "tool", "tool": "Grep", "detail": "pattern: ThemeContext", "title": "<b>Searching</b> for the theme context"},
    {"type": "tool", "tool": "Read", "file": "src/context/ThemeContext.tsx", "title": "<b>Reading</b> <b>ThemeContext.tsx</b>"},
    {"type": "tool", "tool": "Edit", "file": "src/context/ThemeContext.tsx",
     "detail": "+ const [mode, setMode] = useState('light')\n+ const toggle = () => setMode(m => m === 'light' ? 'dark' : 'light')", "code": True,
     "title": "<b>Editing</b> <b>ThemeContext.tsx</b>"},
    {"type": "tool", "tool": "Write", "file": "src/components/DarkModeToggle.tsx",
     "detail": "export function DarkModeToggle() {\n  const { mode, toggle } = useTheme();\n  return <button onClick={toggle}>{mode}</button>;\n}", "code": True,
     "title": "<b>Writing</b> <b>DarkModeToggle.tsx</b>"},
    {"type": "tool", "tool": "Edit", "file": "src/pages/Settings.tsx",
     "detail": "+ import { DarkModeToggle } from '../components/DarkModeToggle'", "code": True,
     "title": "<b>Editing</b> <b>Settings.tsx</b>"},
    {"type": "tool", "tool": "Bash", "detail": "$ npm run build", "code": True, "title": "<b>Executing</b> build"},
    {"type": "tool", "tool": "Bash", "detail": "$ npm test -- theme", "code": True, "title": "<b>Executing</b> theme tests"},
    {"type": "response", "text": "Dark-mode toggle added to settings, wired into theme context, build + tests green."},
]


def post(ev):
    data = json.dumps(ev).encode("utf-8")
    req = urllib.request.Request(URL, data=data, headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=2).read()


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    print("Pushing demo session to the HUD. Open http://localhost:%s" % PORT)
    for ev in SESSION:
        try:
            post(ev)
        except Exception as e:
            print("  ! could not reach server - is server.py running?", e)
            return
        label = ev.get("tool") or ev.get("type")
        print("  ->", label)
        time.sleep(0.9)
    print("Done. Replay any time with `python demo.py`.")


if __name__ == "__main__":
    main()
