<div align="center">

![J.A.R.V.I.S. — watch Claude code in real time](docs/hero.svg)

# J.A.R.V.I.S. — Claude Live Interface

**A real-time, Iron-Man-style HUD that streams Claude Code's actions onto a holographic black-and-blue dashboard — every file read, edit, command, and search, as it happens.**

[![Python](https://img.shields.io/badge/python-3.8%2B-18a8ff)](https://www.python.org/)
[![Dependencies](https://img.shields.io/badge/dependencies-none-34e7ff)](#)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-6b9cc2)](#)
[![License](https://img.shields.io/badge/license-MIT-18a8ff)](LICENSE)

</div>

---

## ✨ What is this?

J.A.R.V.I.S. is a local dashboard that visualizes [Claude Code](https://claude.com/claude-code)
working in real time. Claude Code fires a tiny reporting script on every action it takes; that
script forwards the action to a local server, which streams it live to a browser HUD styled after
Tony Stark's J.A.R.V.I.S. — a pulsing arc reactor, an animated particle field, a color-coded
activity feed, live telemetry, synthesized sound effects, and a spoken British voice.

It's **pure Python standard library + vanilla HTML/CSS/JS** — no `pip install`, no `npm install`,
no build step, nothing to download. If you have Python, you can run it.

## 🎯 Features

- **🔴 Live activity stream** — every Read, Edit, Write, Bash command, search, and prompt appears instantly, color-coded with its own glyph.
- **⚛️ Arc-reactor core** — pulses and spins faster while Claude is busy; shows the current action.
- **📊 Telemetry** — tool-usage bars, files touched, action/error counts, uptime, and throughput.
- **🔊 Sound effects** — synthesized power-up, per-action blips, completion chord, error buzz, and a faint ambient hum (Web Audio — no files).
- **🎙️ Spoken voice** — J.A.R.V.I.S. greets you and narrates key moments; pick any voice your browser offers (see [Voice](#️-voice)).
- **🎛️ Built-in demo** — hit **▶ DEMO** to watch a simulated coding session, no setup required.
- **🪶 Zero dependencies** — one Python file serves everything over Server-Sent Events.

## 🚀 Quick start

```bash
git clone https://github.com/<your-username>/jarvis-hud.git
cd jarvis-hud
python server.py
```

Then open **http://localhost:4321** and click **▶ DEMO** to see it come alive.

> **Windows:** just double-click **`start.bat`** — it launches the server and opens your browser automatically.

That's the whole thing running. To make it stream *real* Claude activity, wire up the hooks below.

## 🔌 Connect it to Claude Code

Claude Code can run a command on every action it takes ([hooks](https://docs.claude.com/en/docs/claude-code/hooks)).
The included **`hooks/report.py`** translates each event and POSTs it to the HUD.

1. Make sure the server is running (`python server.py`).
2. Add the hooks below to your Claude Code settings file:
   - **User-wide:** `~/.claude/settings.json` (every project)
   - **Per-project:** `.claude/settings.json`
3. **Replace `ABSOLUTE_PATH_TO_REPO`** with the full path to your clone.
4. Start a **new** Claude Code session — hooks load when a session starts.

<details>
<summary><b>settings.json hooks block</b> (also provided as <code>jarvis-hooks.json</code>)</summary>

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [ { "type": "command", "command": "python \"ABSOLUTE_PATH_TO_REPO/hooks/report.py\"", "async": true, "timeout": 5 } ] }
    ],
    "PreToolUse": [
      { "matcher": "*", "hooks": [ { "type": "command", "command": "python \"ABSOLUTE_PATH_TO_REPO/hooks/report.py\"", "async": true, "timeout": 5 } ] }
    ],
    "PostToolUse": [
      { "matcher": "*", "hooks": [ { "type": "command", "command": "python \"ABSOLUTE_PATH_TO_REPO/hooks/report.py\"", "async": true, "timeout": 5 } ] }
    ],
    "Notification": [
      { "hooks": [ { "type": "command", "command": "python \"ABSOLUTE_PATH_TO_REPO/hooks/report.py\"", "async": true, "timeout": 5 } ] }
    ],
    "Stop": [
      { "hooks": [ { "type": "command", "command": "python \"ABSOLUTE_PATH_TO_REPO/hooks/report.py\"", "async": true, "timeout": 5 } ] }
    ]
  }
}
```

On Windows, use a full path with escaped backslashes, e.g.
`python \"C:\\Users\\you\\jarvis-hud\\hooks\\report.py\"`.

</details>

The hooks are marked `async`, and `report.py` gives up after ~0.3s — so if the HUD server isn't
running, the hooks stay silent and **never slow Claude down**. Everything stays on your machine;
nothing is sent anywhere.

> ⚠️ **Hooks load when a session starts.** A chat that was already open won't report — open a fresh one.

## 🎛️ Controls

| Button | Action |
|--------|--------|
| **🎙 VOICE** | Toggle the spoken voice |
| **voice dropdown** | Choose which voice J.A.R.V.I.S. speaks with |
| **🔊 SOUND** | Toggle sound effects |
| **▶ DEMO** | Play a simulated coding session |
| **✕ CLEAR** | Wipe the activity feed |

Your toggle and voice choices are remembered between visits.

## 🎙️ Voice

J.A.R.V.I.S. speaks via your browser's built-in speech synthesis — a greeting when it comes online,
plus calm lines on each new directive, on completion, and on errors.

For a genuinely **posh British** voice (rather than a robotic default), open the HUD in
**Microsoft Edge** — it offers free, high-quality *neural* voices including
**"Microsoft Ryan Online (Natural) — English (United Kingdom)"**, about as close to the movie's
J.A.R.V.I.S. as you'll get for free. Pick it from the voice dropdown (British voices are flagged 🇬🇧).
Chrome's *"Google UK English Male"* is a good alternative. On plain Windows you'll only see the
American voices unless you add a UK voice via **Settings → Time & Language → Speech → Manage voices**.

## 🧠 How it works

```
┌──────────────┐   hook event    ┌──────────────┐   Server-Sent     ┌──────────────┐
│ Claude Code  │ ──────────────▶ │  report.py   │ ───── Events ───▶ │  server.py   │
│  (any chat)  │   (stdin JSON)  │  (bridge)    │   POST /event     │  port 4321   │
└──────────────┘                 └──────────────┘                   └──────┬───────┘
                                                                            │ GET /stream (SSE)
                                                                            ▼
                                                                    ┌──────────────┐
                                                                    │   Browser    │
                                                                    │   the HUD    │
                                                                    └──────────────┘
```

The server keeps a small in-memory ring buffer so a freshly opened tab immediately shows recent
context. The browser connects once via `EventSource` and renders each event as it streams in.

## 📁 Project structure

```
server.py            Zero-dependency web server + live event stream (SSE)
start.bat            Windows one-click launcher (server + browser)
demo.py              Pushes a simulated coding session to the HUD
jarvis-hooks.json    Ready-to-paste Claude Code hook config
hooks/report.py      The bridge: Claude Code event  ->  HUD event
public/
  index.html         The HUD markup
  style.css          Black & electric-blue theme
  app.js             SSE client, rendering, canvas effects, demo
  sound.js           Synthesized sound engine + voice
docs/hero.svg        The banner above
```

## ⚙️ Configuration

- **Port** — set `JARVIS_PORT` before launching: `JARVIS_PORT=5000 python server.py` (Windows: `set JARVIS_PORT=5000 && python server.py`). Update the port in `start.bat` / hooks too if you change it.
- **Colors** — edit the CSS variables at the top of [`public/style.css`](public/style.css) (`--blue`, `--cyan`, `--bg`, …).
- **Voice lines & sounds** — tweak the arrays in [`public/sound.js`](public/sound.js).
- **Demo content** — edit the `DEMO` array in [`public/app.js`](public/app.js).

## 🩹 Troubleshooting

| Symptom | Fix |
|---------|-----|
| Nothing appears when Claude works | Is the server running? Did you add the hooks **and start a new chat**? |
| Page is blank | Open `http://localhost:4321` directly; check the terminal for errors. |
| No sound | Click anywhere first (browsers block audio until a user gesture); check the **🔊** toggle. |
| Robotic / American voice | Open in Edge and pick a 🇬🇧 "Natural" voice — see [Voice](#️-voice). |
| `Address already in use` | Another instance is on port 4321; close it or set `JARVIS_PORT`. |

## 📄 License

[MIT](LICENSE) — do whatever you like.

---

<div align="center"><sub>Built for fun with Claude Code. "Sometimes you gotta run before you can walk."</sub></div>
