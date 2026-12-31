// What the hand and the ear get. Every sound is worked out here from the way small metal parts ring; there are no recordings.

/** Adds a struck part to `d`: modes are [Hz, loudness, seconds to die down]. */
const strike = (d, sr, at, modes, hiss = 0, hissLast = 0.0004, seed = 1) => {
  const i0 = Math.round(at * sr); let s = seed * 7919, last = 0;
  const up = (x) => { const u = Math.min(1, x / 0.00025); return u * u * (3 - 2 * u); };
  for (const [f, a, t] of modes) for (let i = i0, n = Math.min(d.length, i0 + Math.ceil(t * 8 * sr)); i < n; i++) { const x = (i - i0) / sr; d[i] += a * Math.exp(-x / t) * Math.sin(2 * Math.PI * f * x) * up(x); }
  if (hiss) for (let i = i0, n = Math.min(d.length, i0 + Math.ceil(hissLast * 9 * sr)); i < n; i++) { const x = (i - i0) / sr; s = (s * 16807) % 2147483647; const r = s / 1073741823.5 - 1; d[i] += hiss * (r - last) * Math.exp(-x / hissLast) * up(x); last = r; }
};
const fit = (d, top) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= top / m; const f = Math.min(d.length, 240); for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f; return d; };
/** name -> samples. Kept apart from the player so it can be checked without a phone. */
export const sounds = {
  // a detent in a well made dial: short, dry, a little body under it. Four that differ slightly, as real ones do.
  ...Object.fromEntries([0, 1, 2, 3].map((k) => ["tick" + k, (sr) => { const d = new Float32Array(sr * 0.045), q = [1, 1.022, 0.985, 1.009][k]; strike(d, sr, 0, [[410 * q, 0.34, 0.0052], [1180 * q, 0.6, 0.0026], [2460 * q, 0.42, 0.0017], [4350 * q, 0.2, 0.0009]], 0.2, 0.00035, k + 3); return fit(d, 1); }])),
  // the bolt: the latch lifts, then the weight lands
  lock: (sr) => {
    const d = new Float32Array(sr * 0.5);
    strike(d, sr, 0, [[980, 0.3, 0.004], [2100, 0.26, 0.0026], [3900, 0.12, 0.0014]], 0.18, 0.0004, 5);
    strike(d, sr, 0.052, [[164, 0.42, 0.034], [318, 0.62, 0.024], [545, 0.6, 0.017], [905, 0.5, 0.011], [1640, 0.36, 0.007], [2870, 0.2, 0.004], [5200, 0.08, 0.0016]], 0.34, 0.0007, 11);
    strike(d, sr, 0.079, [[640, 0.1, 0.012], [1390, 0.08, 0.008], [3120, 0.05, 0.004]], 0.05, 0.0005, 17); return fit(room(d, sr, 0.09, 0.11), 1);
  },
  // approved: two soft bars, a fourth apart
  yes: (sr) => { const d = new Float32Array(sr * 1.1), bar = (at, f, a) => strike(d, sr, at, [[f, a, 0.2], [f * 2.0, a * 0.16, 0.12], [f * 3.93, a * 0.2, 0.05], [f * 9.2, a * 0.05, 0.012]], 0, 0, 1); bar(0, 783.99, 0.7); bar(0.105, 1046.5, 0.9); return fit(room(d, sr, 0.16, 0.2), 1); },
  // frozen: the same bolt with ice on it
  ice: (sr) => { const d = new Float32Array(sr * 1.1), bar = (at, f, a) => strike(d, sr, at, [[f, a, 0.22], [f * 2.76, a * 0.3, 0.1], [f * 5.4, a * 0.16, 0.05]], 0.02, 0.0004, 7); bar(0, 1318.5, 0.5); bar(0.075, 1975.5, 0.42); bar(0.15, 2637, 0.3); return fit(room(d, sr, 0.2, 0.26), 1); },
};
/** A small room around it, so it does not sound like it came out of a wire. */
function room(d, sr, last, wet) {
  const o = Float32Array.from(d);
  for (const [ms, g] of [[7.3, 0.62], [11.9, 0.5], [17.1, 0.42], [23.9, 0.33], [31.7, 0.26], [41.3, 0.19], [53.9, 0.13], [67.1, 0.09]]) { const n = Math.round((ms / 1000) * sr), k = g * wet * 2.2 * Math.exp(-ms / 1000 / last); let lp = 0; for (let i = n; i < d.length; i++) { lp += (d[i - n] - lp) * 0.42; o[i] += lp * k; } }
  return o;
}

let ear, made, out, last = 0, turn = 0; // ear: undefined until tried, null where there is none
/** The sounds are made while nobody waits for them. */
export const ready = () => {
  if (ear !== undefined) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = "ambient"; // the silent switch counts, and music goes on playing
    ear = new AudioContext({ latencyHint: "interactive" }); out = ear.createGain(); out.gain.value = 0.9; out.connect(ear.destination);
    made = Object.fromEntries(Object.entries(sounds).map(([k, f]) => { const d = f(ear.sampleRate), b = ear.createBuffer(1, d.length, ear.sampleRate); b.copyToChannel(d, 0); return [k, b]; }));
  } catch { ear = null; }
};
/** Called on a touch: browsers keep the sound off until then. */
export const listen = () => { ready(); if (ear && ear.state !== "running") ear.resume().catch(() => {}); };
const play = (name, gain, rate = 1) => { if (ear?.state !== "running") return; const n = ear.createBufferSource(), g = ear.createGain(); n.buffer = made[name]; n.playbackRate.value = rate; g.gain.value = gain; n.connect(g).connect(out); n.start(); };
/** @param speed degrees a second: a quick turn sounds lighter, not louder */
export const tick = (speed = 0, strong = false) => { const now = performance.now(); if (now - last < 16) return; last = now; turn = (turn + 1) % 4; const q = Math.min(1, speed / 700); play("tick" + turn, (strong ? 0.3 : 0.2) * (1 - 0.35 * q), (strong ? 0.94 : 1) + 0.06 * q); };
export const thunk = () => play("lock", 0.62);
export const done = (cold) => play(cold ? "ice" : "yes", cold ? 0.13 : 0.17);

// ---- touch
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) || "switch" in HTMLInputElement.prototype;
export const bySwitch = typeof navigator !== "undefined" && iphone();
const buzz = (ms) => { if (!bySwitch && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); };
export const SWITCH = '<input type="checkbox" switch class="touch" aria-hidden="true" tabindex="-1">';
/**
 * On an iPhone a page cannot ask for a tap in the hand. The phone gives one by itself when a finger flips one of its own switches,
 * and it goes on watching the finger for as long as that touch lasts, comparing it with where the switch is now. So the finger rests
 * on an unseen switch, and for every detent the switch is put on the finger's other side: the next movement flips it.
 * The same idea, worked out in detail: github.com/jcruzfff/haptick (MIT).
 */
export function handFeel(input) {
  let live = false, on = false, from = 0, due = 0, moves = 9, away = false;
  const put = (left) => { input.style.transform = `translateX(${left ? -10000 : 10000}px)`; away = true; };
  const flip = () => { if (!due || moves < 2 || performance.now() < from) return false; due--; moves = 0; put(!on); on = !on; return true; };
  return {
    begin() { if (!bySwitch) return; live = true; on = input.checked; from = performance.now() + 260; due = 0; moves = 9; away = false; }, // it only starts watching after a fifth of a second
    move() { if (live) { moves++; if (!flip() && !away && performance.now() >= from) put(on); } },
    tick(n = 1, ms = 5) { buzz(ms); if (live) { due = n > 1 ? n : Math.max(due, 1); flip(); } },
    end() { live = false; input.style.transform = ""; },
  };
}
/** For a button: a label over it that belongs to such a switch. The finger's own tap goes through the label and flips it. */
export const tapFeel = (b) => { if (!bySwitch) return; const l = document.createElement("label"); l.className = "tapf"; l.ariaHidden = "true"; l.innerHTML = '<input type="checkbox" switch tabindex="-1">'; b.append(l); };
