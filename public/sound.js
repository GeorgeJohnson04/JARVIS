/* ===================================================================
   J.A.R.V.I.S. sound engine
   All audio is synthesized live with the Web Audio API — no files,
   no downloads, works offline. Browsers require a user gesture before
   audio can start, so we resume the context on the first interaction.
   =================================================================== */
const Snd = (() => {
  let ctx, master, enabled, ambient = null;

  // start muted-or-not based on saved preference (default: ON)
  enabled = localStorage.getItem("jarvis-sound") !== "off";

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }

  function resume() {
    init();
    if (ctx && ctx.state === "suspended") ctx.resume();
  }

  /* a single shaped tone, optionally gliding to another frequency */
  function tone(freq, dur, { type = "sine", vol = 0.2, slideTo = 0, delay = 0 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function chord(freqs, dur, opts = {}) {
    freqs.forEach((f, i) => tone(f, dur, { ...opts, delay: (opts.stagger || 0.06) * i }));
  }

  /* ----- the sound palette -------------------------------------- */
  const PALETTE = {
    event:    () => tone(680, 0.08, { type: "triangle", vol: 0.10 }),
    read:     () => tone(600, 0.07, { type: "sine", vol: 0.09 }),
    search:   () => tone(720, 0.06, { type: "triangle", vol: 0.09, slideTo: 900 }),
    edit:     () => tone(820, 0.09, { type: "triangle", vol: 0.12 }),
    write:    () => { tone(700, 0.06, { vol: 0.10 }); tone(980, 0.09, { type: "triangle", vol: 0.11, delay: 0.06 }); },
    bash:     () => tone(420, 0.10, { type: "sawtooth", vol: 0.07, slideTo: 520 }),
    prompt:   () => { tone(520, 0.09, { type: "sine", vol: 0.13 }); tone(780, 0.12, { type: "triangle", vol: 0.12, delay: 0.07 }); },
    thinking: () => tone(360, 0.14, { type: "sine", vol: 0.06, slideTo: 420 }),
    done:     () => chord([660, 880, 1175], 0.16, { type: "triangle", vol: 0.11, stagger: 0.08 }),
    error:    () => { tone(170, 0.32, { type: "sawtooth", vol: 0.14, slideTo: 90 }); tone(120, 0.32, { type: "square", vol: 0.06 }); },
    click:    () => tone(900, 0.04, { type: "square", vol: 0.05 }),
    hover:    () => tone(1200, 0.025, { type: "sine", vol: 0.03 }),
    boot:     () => {
      tone(180, 0.9, { type: "sine", vol: 0.16, slideTo: 1200 });
      tone(90, 0.9, { type: "triangle", vol: 0.08, slideTo: 600 });
      chord([523, 659, 784, 1047], 0.5, { type: "triangle", vol: 0.10, stagger: 0.1 });
    },
  };

  /* ----- faint "powered-on" ambient drone ----------------------- */
  function startAmbient() {
    if (!ctx || ambient) return;
    const g = ctx.createGain();
    g.gain.value = 0.018;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = "sine"; o2.type = "sine";
    o1.frequency.value = 55; o2.frequency.value = 55.4; // gentle beating
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.12; lfoGain.gain.value = 0.01;
    lfo.connect(lfoGain); lfoGain.connect(g.gain);
    o1.connect(g); o2.connect(g); g.connect(master);
    o1.start(); o2.start(); lfo.start();
    ambient = { o1, o2, lfo, g };
  }
  function stopAmbient() {
    if (!ambient) return;
    try { ambient.o1.stop(); ambient.o2.stop(); ambient.lfo.stop(); } catch (_) {}
    ambient = null;
  }

  function play(key) {
    if (!enabled) return;
    resume();
    (PALETTE[key] || PALETTE.event)();
  }

  function setEnabled(v) {
    enabled = v;
    localStorage.setItem("jarvis-sound", v ? "on" : "off");
    if (v) { resume(); startAmbient(); } else { stopAmbient(); }
  }

  return {
    play,
    setEnabled,
    isEnabled: () => enabled,
    toggle() { setEnabled(!enabled); return enabled; },
    resume() { resume(); if (enabled) startAmbient(); },
  };
})();

window.Snd = Snd;


/* ===================================================================
   J.A.R.V.I.S. voice
   Spoken lines via the browser's built-in speech synthesis (no files).
   Greets you when the interface comes online and narrates key moments.
   =================================================================== */
const Voice = (() => {
  const synth = window.speechSynthesis;
  let enabled = localStorage.getItem("jarvis-voice") !== "off";
  let voice = null;
  const SAVED = "jarvis-voice-name";

  // Higher score = more "posh British Jarvis". Neural ("Natural") voices and
  // en-GB males win; American/female voices are pushed down.
  function score(v) {
    const n = (v.name || "").toLowerCase();
    const lang = (v.lang || "").toLowerCase();
    let s = 0;
    if (n.includes("natural")) s += 8;                 // Edge neural voices (much better)
    if (n.includes("ryan")) s += 6;                    // Edge UK male — very Jarvis
    if (n.includes("google uk english male")) s += 6;  // Chrome UK male
    if (lang.startsWith("en-gb")) s += 5;              // British
    else if (lang.startsWith("en-ie") || lang.startsWith("en-au")) s += 2;
    else if (lang.startsWith("en")) s += 1;
    if (/\b(george|guy|oliver|arthur|thomas|daniel|james|brian|male)\b/.test(n)) s += 3;
    if (/\b(sonia|libby|hazel|zira|female|susan|catherine|samantha|victoria)\b/.test(n)) s -= 3;
    return s;
  }

  // English voices, best first — used to populate the picker.
  function englishVoices() {
    if (!synth) return [];
    return synth.getVoices()
      .filter((v) => (v.lang || "").toLowerCase().startsWith("en"))
      .sort((a, b) => score(b) - score(a));
  }

  function pickVoice() {
    if (!synth) return;
    const all = synth.getVoices();
    if (!all.length) return;
    const savedName = localStorage.getItem(SAVED);
    const saved = savedName && all.find((v) => v.name === savedName);
    voice = saved || englishVoices()[0] || all[0];
  }
  if (synth) {
    pickVoice();
    synth.addEventListener("voiceschanged", pickVoice);
  }

  function setVoiceByName(name) {
    if (!synth) return;
    const v = synth.getVoices().find((x) => x.name === name);
    if (v) { voice = v; localStorage.setItem(SAVED, name); }
  }

  // Measured, posh delivery. Neural voices already sound great, so we only
  // slow it slightly; pitch left near-natural to avoid distorting them.
  function speak(text, { rate = 0.9, pitch = 0.95, vol = 1 } = {}) {
    if (!enabled || !synth || !text) return;
    try {
      synth.cancel();            // never let lines pile up
      const u = new SpeechSynthesisUtterance(text);
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = rate; u.pitch = pitch; u.volume = vol;
      synth.speak(u);
    } catch (_) {}
  }

  const LINES = {
    online: [
      "Good evening, sir. All systems are online.",
      "J.A.R.V.I.S. at your service, sir.",
      "Systems online. A pleasure to see you, sir.",
      "All systems nominal. Standing by, sir.",
    ],
    directive: ["At once, sir.", "Very good, sir.", "As you wish, sir.", "Right away, sir.", "Consider it done, sir."],
    done: ["Task complete, sir.", "All finished, sir.", "There you are, sir.", "Very good — the task is complete, sir.", "Done and dusted, sir."],
    error: ["I'm afraid we've encountered a problem, sir.", "Something appears to have gone wrong, sir.", "An error, sir. Shall I take a closer look?"],
    offline: ["Powering down. Good night, sir.", "Going offline, sir."],
  };
  function say(key) {
    const a = LINES[key];
    if (a) speak(a[(Math.random() * a.length) | 0]);
  }

  function setEnabled(v) {
    enabled = v;
    localStorage.setItem("jarvis-voice", v ? "on" : "off");
    if (!v && synth) synth.cancel();
  }

  return {
    speak, say, setEnabled, setVoiceByName,
    voices: englishVoices,
    currentName: () => (voice ? voice.name : null),
    isEnabled: () => enabled,
    available: () => !!synth,
    toggle() { setEnabled(!enabled); return enabled; },
  };
})();

window.Voice = Voice;
