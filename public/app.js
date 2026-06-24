/* ===================================================================
   J.A.R.V.I.S. HUD client
   Connects to the SSE stream, renders Claude's live activity, drives
   the canvas background, and can play a self-contained demo session.
   =================================================================== */

const $ = (id) => document.getElementById(id);

const state = {
  actions: 0,
  errors: 0,
  files: new Map(),     // path -> touch count
  tools: new Map(),     // tool -> count
  startTime: Date.now(),
  lastEventTime: 0,
  eventTimes: [],       // for throughput
  busyTimer: null,
};

let suppressUntil = 0;   // mutes the burst of replayed events after (re)connect
let lastLabel = "";

/* ---- tool glyphs + classification --------------------------------- */
const GLYPH = {
  Read: "👁", Edit: "✎", Write: "✚", MultiEdit: "✎",
  Bash: "❯", PowerShell: "❯", Grep: "⌕", Glob: "⌗",
  WebFetch: "🌐", WebSearch: "🔎", Task: "◈", Agent: "◈",
  TodoWrite: "☑", NotebookEdit: "✎", prompt: "▸", thinking: "✦",
  response: "✓", system: "■", default: "◆",
};
function glyphFor(ev) {
  if (ev.type === "prompt") return GLYPH.prompt;
  if (ev.type === "thinking") return GLYPH.thinking;
  if (ev.type === "response") return GLYPH.response;
  if (ev.type === "system") return GLYPH.system;
  return GLYPH[ev.tool] || GLYPH.default;
}

/* ===================== BOOT SEQUENCE ===================== */
const BOOT_LINES = [
  "> initializing arc reactor.................. [OK]",
  "> loading neural subroutines............... [OK]",
  "> calibrating holographic interface........ [OK]",
  "> establishing uplink to Claude............ [OK]",
  "> all systems nominal.",
  "",
  "  Good to see you, sir.",
];
function runBoot() {
  const log = $("bootlog");
  let i = 0;
  const tick = () => {
    if (i < BOOT_LINES.length) {
      log.textContent += BOOT_LINES[i] + "\n";
      i++;
      setTimeout(tick, 230 + Math.random() * 160);
    } else {
      setTimeout(() => {
        $("boot").classList.add("gone");
        Snd.play("boot");
        setTimeout(() => Voice.say("online"), 650);   // greeting after the power-up tone
      }, 700);
    }
  };
  tick();
}

/* ===================== SSE CONNECTION ===================== */
let es;
function connect() {
  es = new EventSource("/stream");
  es.onopen = () => { setConn(true); suppressUntil = Date.now() + 700; };
  es.onerror = () => { setConn(false); };
  es.onmessage = (e) => {
    try { handleEvent(JSON.parse(e.data)); } catch (_) {}
  };
}
function setConn(ok) {
  const pill = $("conn");
  pill.classList.toggle("on", ok);
  pill.classList.toggle("off", !ok);
  pill.querySelector("span").textContent = ok ? "ONLINE" : "RECONNECTING";
}

/* ===================== EVENT HANDLING ===================== */
function handleEvent(ev) {
  if (ev.kind === "clear") { clearUI(); return; }

  // normalize
  const type = ev.type || "tool";
  const phase = ev.phase || "single";
  const tool = ev.tool || "";
  const status = ev.status || "ok";

  // de-dup: a tool "start" then "end" updates the same card if id matches
  renderEvent(ev, type, phase, tool, status);

  // stats (count completed / single actions, not every start)
  if (type === "tool" && phase !== "start") {
    state.actions++;
    bump(state.tools, tool || "tool");
  } else if (type === "tool" && phase === "start") {
    // still reflect tool activity immediately
  }
  if (type === "prompt" || type === "response") {
    // not counted as actions
  }
  if (status === "error") state.errors++;

  if (ev.file) {
    bump(state.files, ev.file);
    renderFiles();
  }

  state.lastEventTime = Date.now();
  state.eventTimes.push(state.lastEventTime);
  if (state.eventTimes.length > 200) state.eventTimes.shift();

  updateCurrent(ev, type, tool, status);
  updateStats();
  renderTools();
  setBusy(true);
  flickerTicker(ev);
  cue(ev, type, phase, tool, status);
}

function bump(map, key) { map.set(key, (map.get(key) || 0) + 1); }

/* ---- audio + screen-flash cues ---- */
function cue(ev, type, phase, tool, status) {
  if (Date.now() < suppressUntil) return;   // don't replay sounds on reconnect
  if (type === "tool") {
    if (phase === "end") {
      if (status === "error") { Snd.play("error"); flash(true); Voice.say("error"); }
    } else {
      Snd.play(status === "error" ? "error" : soundKeyFor(tool));
      if (status === "error") { flash(true); Voice.say("error"); }
    }
  } else if (type === "prompt") {
    Snd.play("prompt"); flash(false); Voice.say("directive");
  } else if (type === "thinking") {
    Snd.play("thinking");
  } else if (type === "response") {
    Snd.play("done"); flash(false); Voice.say("done");
  }
}
function soundKeyFor(tool) {
  const t = tool || "";
  if (/Read/i.test(t)) return "read";
  if (/Grep|Glob|Search/i.test(t)) return "search";
  if (/Write/i.test(t)) return "write";
  if (/Edit/i.test(t)) return "edit";
  if (/Bash|Power/i.test(t)) return "bash";
  return "event";
}
function flash(err) {
  const f = $("flash");
  if (!f) return;
  f.classList.toggle("err", !!err);
  f.classList.remove("go");
  void f.offsetWidth;          // restart the animation
  f.classList.add("go");
}

/* ---- feed rendering ---- */
const feed = $("feed");
const cardById = new Map();

function renderEvent(ev, type, phase, tool, status) {
  // update existing "start" card on its matching "end"
  if (phase === "end" && ev.id && cardById.has(ev.id)) {
    const card = cardById.get(ev.id);
    card.classList.remove("thinking");
    card.classList.add(status === "error" ? "error" : "done");
    const det = card.querySelector(".ev-detail");
    if (det && ev.detail) det.textContent = ev.detail;
    return;
  }

  const card = document.createElement("div");
  let cls = "event " + type;
  if (status === "error") cls = "event error";
  if (type === "tool" && phase === "start") cls += " thinking";
  card.className = cls;

  const time = new Date(ev.ts || Date.now()).toLocaleTimeString("en-GB");
  const title = ev.title || titleFor(ev, type, tool);
  const detailRaw = ev.detail || "";
  const isCode = ev.code || /^(\$|>|npm |python |git |node )/.test(detailRaw);

  card.innerHTML = `
    <div class="ev-icon">${glyphFor(ev)}</div>
    <div class="ev-body">
      <div class="ev-title">${title}</div>
      ${detailRaw ? `<div class="ev-detail ${isCode ? "code" : ""}">${escapeHtml(detailRaw)}</div>` : ""}
    </div>
    <div class="ev-time">${time}</div>`;

  feed.appendChild(card);
  if (ev.id && phase === "start") cardById.set(ev.id, card);

  // keep DOM trim
  while (feed.children.length > 120) {
    const first = feed.firstChild;
    for (const [k, v] of cardById) if (v === first) cardById.delete(k);
    feed.removeChild(first);
  }

  const nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
  if (nearBottom) feed.scrollTop = feed.scrollHeight;
}

function titleFor(ev, type, tool) {
  if (type === "prompt") return `<b>Directive received:</b> ${escapeHtml(ev.text || "")}`;
  if (type === "thinking") return `<b>Reasoning…</b> ${escapeHtml(ev.text || "")}`;
  if (type === "response") return `<b>Task complete.</b> ${escapeHtml(ev.text || "")}`;
  if (type === "system") return escapeHtml(ev.message || ev.text || "system");
  const target = ev.file ? ` <b>${escapeHtml(short(ev.file))}</b>` : "";
  const verb = { Read: "Reading", Edit: "Editing", Write: "Writing", MultiEdit: "Editing",
    Bash: "Executing", PowerShell: "Executing", Grep: "Searching", Glob: "Scanning",
    WebFetch: "Fetching", WebSearch: "Searching web", Task: "Dispatching agent" }[tool] || tool || "Working";
  return `<b>${verb}</b>${target}`;
}

/* ---- current-action panel ---- */
function updateCurrent(ev, type, tool, status) {
  const label =
    type === "prompt" ? "RECEIVING" :
    type === "thinking" ? "REASONING" :
    type === "response" ? "COMPLETE" :
    (tool || "ACTIVE").toUpperCase();
  if (label !== lastLabel) { scrambleText($("currentTool"), label); lastLabel = label; }
  $("reactorGlyph").textContent = glyphFor(ev);

  const detail = ev.title ? stripTags(ev.title) :
    (ev.text || ev.detail || titleFor(ev, type, tool));
  $("currentDetail").innerHTML = escapeHtml(stripTags(detail)).slice(0, 160);

  const reactor = $("reactor");
  reactor.classList.toggle("busy", status !== "error");
}

/* ---- stats ---- */
function updateStats() {
  $("statActions").textContent = state.actions;
  $("statFiles").textContent = state.files.size;
  $("statErrors").textContent = state.errors;
  $("lastEvent").textContent = "just now";
}
function renderTools() {
  const max = Math.max(1, ...state.tools.values());
  const sorted = [...state.tools.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  $("tools").innerHTML = sorted.map(([name, n]) => `
    <div class="tool-row">
      <span class="tname">${escapeHtml(name)}</span>
      <span class="tool-bar"><i style="width:${(n / max) * 100}%"></i></span>
      <span class="tcount">${n}</span>
    </div>`).join("") || `<div class="empty">— no tools used yet —</div>`;
}
function renderFiles() {
  const sorted = [...state.files.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  $("files").innerHTML = sorted.map(([f, n]) => `
    <div class="file-row"><span>${escapeHtml(short(f))}</span><b>${n}×</b></div>`).join("")
    || `<div class="empty">— none yet —</div>`;
}

/* ---- reactor busy auto-reset ---- */
function setBusy(on) {
  const reactor = $("reactor");
  reactor.classList.add("busy");
  clearTimeout(state.busyTimer);
  state.busyTimer = setTimeout(() => {
    reactor.classList.remove("busy");
    $("currentTool").textContent = "IDLE";
    $("currentDetail").textContent = "Standing by for the next directive.";
    $("reactorGlyph").textContent = "◆";
  }, 4000);
}

/* ---- ticker ---- */
function flickerTicker(ev) {
  const txt = stripTags(ev.title || ev.text || titleFor(ev, ev.type || "tool", ev.tool || ""));
  $("ticker").textContent = "» " + txt.slice(0, 120);
}

function clearUI() {
  feed.innerHTML = "";
  cardById.clear();
}

/* ===================== UTILITIES ===================== */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function stripTags(s) { return String(s).replace(/<[^>]*>/g, ""); }

/* decode-in text effect for the big status label */
const SCRAMBLE_CHARS = "!<>-_\\/[]{}=+*^?#%$@";
let scrambleTimer;
function scrambleText(el, text) {
  clearInterval(scrambleTimer);
  text = String(text);
  let frame = 0;
  const steps = 11;
  scrambleTimer = setInterval(() => {
    const reveal = (frame / steps) * text.length;
    let out = "";
    for (let i = 0; i < text.length; i++) {
      out += i < reveal ? text[i] : SCRAMBLE_CHARS[(Math.random() * SCRAMBLE_CHARS.length) | 0];
    }
    el.textContent = out;
    if (++frame > steps) { clearInterval(scrambleTimer); el.textContent = text; }
  }, 28);
}
function short(p) {
  const parts = String(p).replace(/\\/g, "/").split("/");
  return parts.length > 2 ? ".../" + parts.slice(-2).join("/") : p;
}

/* ===================== CLOCK / UPTIME ===================== */
setInterval(() => {
  $("clock").textContent = new Date().toLocaleTimeString("en-GB");
  const up = Math.floor((Date.now() - state.startTime) / 1000);
  const m = String(Math.floor(up / 60)).padStart(2, "0");
  const s = String(up % 60).padStart(2, "0");
  $("uptime").textContent = `${m}:${s}`;
  const recent = state.eventTimes.filter((t) => Date.now() - t < 60000).length;
  $("rate").textContent = `${recent}/min`;
  if (state.lastEventTime) {
    const ago = Math.floor((Date.now() - state.lastEventTime) / 1000);
    $("lastEvent").textContent = ago < 2 ? "just now" : `${ago}s ago`;
  }
}, 1000);

/* ===================== CANVAS BACKGROUND ===================== */
function startCanvas() {
  const cv = $("bg");
  const ctx = cv.getContext("2d");
  let w, h, particles = [];
  function resize() {
    w = cv.width = innerWidth; h = cv.height = innerHeight;
    particles = Array.from({ length: Math.min(90, Math.floor(w / 18)) }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      r: Math.random() * 1.6 + .4,
    }));
  }
  resize(); addEventListener("resize", resize);

  let sweep = 0;
  function draw() {
    ctx.clearRect(0, 0, w, h);

    // hex/grid dots
    ctx.fillStyle = "rgba(20,90,150,0.10)";
    const gap = 46;
    for (let x = 0; x < w; x += gap)
      for (let y = 0; y < h; y += gap) {
        ctx.beginPath(); ctx.arc(x, y, 1, 0, 7); ctx.fill();
      }

    // radar sweep from a corner
    sweep += 0.004;
    const cx = w * 0.5, cy = h * 0.55, R = Math.max(w, h);
    const g = ctx.createConicGradient ? ctx.createConicGradient(sweep, cx, cy) : null;
    if (g) {
      g.addColorStop(0, "rgba(30,170,255,0.06)");
      g.addColorStop(0.04, "rgba(30,170,255,0.0)");
      g.addColorStop(1, "rgba(30,170,255,0.0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
    }

    // particles + links
    for (const p of particles) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7);
      ctx.fillStyle = "rgba(52,231,255,0.55)"; ctx.fill();
    }
    for (let i = 0; i < particles.length; i++)
      for (let j = i + 1; j < particles.length; j++) {
        const a = particles[i], b = particles[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 120) {
          ctx.strokeStyle = `rgba(30,150,230,${(1 - d / 120) * 0.12})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    requestAnimationFrame(draw);
  }
  draw();
}

/* ===================== DEMO SESSION ===================== */
const DEMO = [
  { type: "prompt", text: "Build a login form with validation", title: "<b>Directive received:</b> Build a login form with validation" },
  { type: "thinking", text: "Planning component structure and validation rules…", title: "<b>Reasoning…</b> Planning component structure and validation rules" },
  { type: "tool", tool: "Glob", title: "<b>Scanning</b> project for existing components", detail: "src/components/**/*.tsx" },
  { type: "tool", tool: "Read", file: "src/components/Auth.tsx", title: "<b>Reading</b> <b>src/components/Auth.tsx</b>" },
  { type: "tool", tool: "Grep", title: "<b>Searching</b> for validation helpers", detail: "pattern: validateEmail" },
  { type: "tool", tool: "Write", file: "src/components/LoginForm.tsx", title: "<b>Writing</b> <b>LoginForm.tsx</b>", detail: "export function LoginForm() {\n  const [email, setEmail] = useState('');\n  ...\n}", code: true },
  { type: "tool", tool: "Edit", file: "src/styles/forms.css", title: "<b>Editing</b> <b>forms.css</b>", detail: ".login-form { display: grid; gap: 12px; }" },
  { type: "tool", tool: "Bash", title: "<b>Executing</b> test suite", detail: "$ npm test -- LoginForm", code: true },
  { type: "tool", tool: "Read", file: "src/components/LoginForm.tsx", title: "<b>Reading</b> <b>LoginForm.tsx</b> to verify" },
  { type: "tool", tool: "Edit", file: "src/components/LoginForm.tsx", title: "<b>Editing</b> <b>LoginForm.tsx</b>", detail: "+ aria-label, + error messaging" },
  { type: "tool", tool: "Bash", title: "<b>Executing</b> lint", detail: "$ npm run lint", code: true },
  { type: "response", text: "Login form created with email/password validation, ARIA labels, and passing tests.", title: "<b>Task complete.</b> Login form built, validated, and tested." },
];
async function playDemo() {
  for (const ev of DEMO) {
    await post("/event", ev);
    await sleep(700 + Math.random() * 700);
  }
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function post(path, body) {
  try {
    await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (_) {}
}

/* ===================== WIRE-UP ===================== */
$("demoBtn").addEventListener("click", () => { Snd.play("click"); playDemo(); });
$("clearBtn").addEventListener("click", () => { Snd.play("click"); post("/clear", {}); });

// sound toggle
const soundBtn = $("soundBtn");
function reflectSound() {
  const on = Snd.isEnabled();
  soundBtn.classList.toggle("muted", !on);
  soundBtn.innerHTML = on ? "🔊 SOUND" : "🔇 MUTED";
}
soundBtn.addEventListener("click", () => {
  const on = Snd.toggle();
  reflectSound();
  if (on) Snd.play("boot");
});
reflectSound();

// voice toggle
const voiceBtn = $("voiceBtn");
function reflectVoice() {
  const on = Voice.isEnabled() && Voice.available();
  voiceBtn.classList.toggle("muted", !on);
  voiceBtn.innerHTML = on ? "🎙 VOICE" : "🎙 VOICE OFF";
}
voiceBtn.addEventListener("click", () => {
  const on = Voice.toggle();
  reflectVoice();
  if (on) Voice.say("online");   // the click is the gesture that lets speech start
});
if (!Voice.available()) voiceBtn.disabled = true;
reflectVoice();

// voice picker — lists the English voices this browser offers
const voiceSelect = $("voiceSelect");
function labelVoice(v) {
  const lang = (v.lang || "").toLowerCase();
  const flag = lang.startsWith("en-gb") ? "🇬🇧 " : lang.startsWith("en-us") ? "🇺🇸 " : "";
  const name = v.name
    .replace(/^Microsoft /, "")
    .replace(/ Online \(Natural\)/, " (Natural)")
    .replace(/ - .*/, "");
  return flag + name;
}
function populateVoices() {
  if (!Voice.available()) { voiceSelect.style.display = "none"; return; }
  const list = Voice.voices();
  if (!list.length) return;                 // voices not loaded yet; voiceschanged will refire
  const cur = Voice.currentName();
  voiceSelect.innerHTML = list
    .map((v) => `<option value="${v.name.replace(/"/g, "&quot;")}"${v.name === cur ? " selected" : ""}>${labelVoice(v)}</option>`)
    .join("");
}
voiceSelect.addEventListener("change", () => {
  Voice.setVoiceByName(voiceSelect.value);
  if (!Voice.isEnabled()) { Voice.toggle(); reflectVoice(); }   // turn voice on if it was off
  Voice.say("online");                                          // hear the chosen voice immediately
});
populateVoices();
if (window.speechSynthesis) speechSynthesis.addEventListener("voiceschanged", populateVoices);

// subtle hover blips on all HUD buttons
document.querySelectorAll(".hud-btn").forEach((b) =>
  b.addEventListener("mouseenter", () => Snd.play("hover")));

// browsers need a user gesture before audio can start
["click", "keydown", "touchstart"].forEach((evt) =>
  document.addEventListener(evt, () => Snd.resume(), { once: true }));

runBoot();
startCanvas();
connect();
