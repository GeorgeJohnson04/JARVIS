# J.A.R.V.I.S. — Claude Live Interface

A real-time, Iron-Man-style HUD that shows Claude Code's actions as they happen —
every file read, edit, command, and search streams onto a black-and-electric-blue
holographic dashboard with a pulsing arc reactor.

Pure Python standard library + vanilla HTML/CSS/JS. **No installs, no dependencies.**

---

## Quick start

1. **Double-click `start.bat`** (or run `python server.py` in this folder).
2. Your browser opens **http://localhost:4321** and the interface boots up.
3. Click **▶ DEMO** in the top-right to watch a simulated coding session animate.

That's the whole thing working. To make it stream *real* Claude activity, wire up
the hooks below.

---

## Make it show the REAL me (Claude Code hooks)

Claude Code fires a script on every action it takes; that script forwards the
action to the HUD. **This is already installed** in your Claude settings
(`C:\Users\Tommy_w7c1d3j\.claude\settings.json`) — hooks on UserPromptSubmit,
PreToolUse, PostToolUse, Notification, and Stop, all marked `async` so they never
slow Claude down. (`jarvis-hooks.json` in this folder is just a reference copy.)

To watch a session:

1. Start the server (`start.bat`).
2. **Start a brand-new Claude Code chat** and give it a task.

The important rule: **Claude only loads hooks when a session starts.** A chat that
was already open before the hooks were installed won't report — open a fresh one.

Now every Read, Edit, Write, Bash command, search, and prompt shows up live on the
HUD as Claude works. If the server isn't running, the hooks stay silent and never
slow Claude down (they give up after ~0.3s).

> The hook bridge reads each event Claude emits, summarizes it, and POSTs it to
> `http://localhost:4321/event`. It always exits cleanly, so a stopped HUD can
> never break your Claude session.

---

## What you're looking at

| Panel | Shows |
|-------|-------|
| **Core Status** (left) | Arc reactor + the action happening *right now*, plus live counts of actions / files / errors |
| **Activity Stream** (center) | A live, color-coded feed of every action — each tool has its own glyph and color |
| **Tool Telemetry** (right) | Bar chart of which tools were used most, the files touched, and session stats (uptime, throughput) |

Buttons (top-right): **🔊 SOUND** toggles audio · **▶ DEMO** plays a fake session · **✕ CLEAR** wipes the feed.

### Sound & effects

Synthesized **Jarvis-style audio** (no files, works offline): a power-up tone on boot,
distinct blips for each action type (read / edit / write / run / search), a soft chord
when a task completes, and a low buzz on errors — plus a faint "powered-on" ambient hum.
A blue screen-pulse flashes on new directives and a red one on errors, and the status
readout "decodes" itself with a scramble effect. Toggle it all with the **🔊 SOUND**
button (your choice is remembered). Browsers require one click before audio can start.

---

## Files

```
server.py          The zero-dependency web server + live event stream (SSE)
public/sound.js    Synthesized sound-effects engine (Web Audio, no files)
demo.py            Pushes a simulated coding session to the HUD
start.bat          Double-click launcher (starts server + opens browser)
jarvis-hooks.json  Ready-to-paste Claude Code hook config
hooks/report.py    The bridge: Claude Code event  ->  HUD event
public/            The HUD itself (index.html, style.css, app.js)
.claude/launch.json  Lets the in-app preview run the server
```

## Tweaks

- **Change the port:** set an environment variable `JARVIS_PORT` before launching,
  e.g. `set JARVIS_PORT=5000 && python server.py`. (Also update the port in
  `start.bat` and `jarvis-hooks.json` if you do.)
- **Colors:** edit the CSS variables at the top of `public/style.css` (`--blue`,
  `--cyan`, `--bg`, …).
- **Boot message / demo content:** edit the arrays near the top of `public/app.js`.

Enjoy, sir.
