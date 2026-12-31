// The vault's dial. Turning it to the end is the approval. The metal was drawn once, ahead of time (art/); the page turns and moves
// finished pictures, and the light in the channel comes from light.js. There is one dial for the whole phone: it rests, asks and answers.
import brush from "./dial/brush.webp";
import face from "./dial/face.webp";
import { SWITCH, done, handFeel, listen, ready, thunk, tick as click } from "./feel.js";
import gloss from "./dial/gloss.webp";
import { FROM, TICKS, TO, light } from "./light.js";
import shadow from "./dial/shadow.webp";
import side from "./dial/side.webp";

const TOOTH = 2, TAKES = 0.8; // past TAKES of the way it finishes by itself
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), soft = (x) => x * x * (3 - 2 * x);

const picture = () => {
  const img = (c, s) => `<img class="${c}" src="${s}" alt="" draggable="false" decoding="sync">`, set = document.createElement("div"); set.className = "set"; set.ariaHidden = "true";
  set.innerHTML = `<div class="tilt">${img("cast", shadow)}<div class="dial">${img("side", side)}${img("face", face)}${img("brush", brush)}<div class="arm"><i></i></div><div class="glass"></div>${img("gloss", gloss)}</div></div><b class="grip">${SWITCH}</b>`; return set;
};

/**
 * @param sun the layer that is the room with the light on
 * @param quiet no sound and no taps in the hand: this dial only follows what is done elsewhere
 * Modes: "rest" (nothing asked), "ask" (a finger can turn it), "wait" (somebody else is asked), "hold" (asked, but a passcode answers), "open" (at its end).
 */
export function dial(sun, { quiet = false } = {}) {
  const set = picture(), body = set.querySelector(".tilt"), grip = set.querySelector(".grip"), teeth = set.querySelector(".side"), arm = set.querySelector(".arm"), skin = set.querySelector(".brush"), glass = set.querySelector(".glass");
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches, L = light(), S = L.st, hand = handFeel(grip.firstElementChild);
  let mode = "rest", on = {}, a = FROM, v = 0, to = FROM, press = 0, pv = 0, tx = 0, ty = 0, gx = 0, gy = 0, held = false, locked = false, met = false, last = 0, was = 0, moved = 0, finger = 0, notch = 0, running = false, timer = 0, sky = 0, shut = 0, close = 0, comet = -1, late = 0, ice = 0, still = 0, buzzed = 0;
  Object.assign(S, { a, rot: 0, gain: 1, end: null, run: null, runGain: 0, show: 0, ice: 0 }); grip.before(L.cv);

  const paint = () => {
    const p = clamp((a - FROM) / (TO - FROM)), rot = ((a % TOOTH) + TOOTH) % TOOTH, turn = `rotate(${a.toFixed(2)}deg)`;
    arm.style.transform = turn; skin.style.transform = turn; teeth.style.transform = `rotate(${rot.toFixed(3)}deg)`;
    body.style.transform = `perspective(900px) rotateX(${(-ty).toFixed(3)}deg) rotateY(${tx.toFixed(3)}deg) scale(${(1 - 0.014 * press).toFixed(4)})`; S.tx = tx; S.ty = ty; S.k = 1 - 0.014 * press;
    S.a = a; S.rot = rot; S.ice = ice; S.end = close > 0 ? a + (FROM + 360 - a) * soft(close) : null; sun.style.opacity = sky.toFixed(3);
    L.draw();
    const n = Math.round(p * (TICKS - 1)); if (n !== notch) { const far = n % 11 === 0; notch = n; if (!quiet && (held || (locked && !met))) { click(Math.abs(v), far); const t = performance.now(); if (t - buzzed > 34) { buzzed = t; hand.tick(1, far ? 9 : 5); } } }
  };
  const meet = () => { if (met) return; met = true; shut = 0; v = calm ? 0 : clamp(v, 120, 260); pv = calm ? 0 : 30; set.classList.add("met"); if (!quiet) { thunk(); hand.tick(3, [14, 34, 22]); } };
  const tick = (now) => {
    if (!set.isConnected) { running = false; return; } // a screen without the dial is up
    const dt = Math.min(0.034, (now - was) / 1000 || 0.016); was = now; let more = false;
    late = dt > 0.027 ? late + 1 : Math.max(0, late - 2); if (late > 16) { late = 0; L.ease(); }
    if (held) { v += ((a - last) / dt - v) * 0.3; last = a; more = true; }
    else if (calm) { a = to; v = 0; if (locked) meet(); }
    else for (let i = 0; i < 4; i++) { // a spring, in small steps so a slow frame cannot throw it off
      const h = dt / 4, k = met ? 420 : locked ? 230 : 95, d = met ? 21 : locked ? 25 : 16; v += ((to - a) * k - v * d) * h; a += v * h;
      if (!locked && a < FROM) { a = FROM; v *= -0.18; }
      if (locked && !met && a >= TO) meet();
    }
    for (let i = 0; i < 4; i++) { const h = dt / 4; pv += (((held ? 1 : 0) - press) * 520 - pv * 26) * h; press += pv * h; }
    const e = 1 - Math.exp(-dt * 11); tx += ((held ? gx : 0) - tx) * e; ty += ((held ? gy : 0) - ty) * e;
    const day = met ? (on.cold ? 0.3 : 1) : 0.62 * soft(clamp((a - FROM) / (TO - FROM))); sky += (day - sky) * (1 - Math.exp(-dt * (met ? 7 : 14))); if (Math.abs(day - sky) > 0.002) more = true; else sky = day;
    const see = mode === "rest" ? 0 : 1; if (S.show !== see) { S.show = calm ? see : clamp(S.show + (see ? dt / 0.85 : -dt / 0.4)); more = true; } // the scale is drawn when there is a question
    const cold = on.cold ? 1 : 0; ice += (cold - ice) * (1 - Math.exp(-dt * 7)); if (Math.abs(cold - ice) > 0.004) more = true; else ice = cold;
    if (met) { shut += dt; close = calm ? 1 : clamp(shut / 0.5); S.gain = 1 + 0.75 * Math.exp(-(((shut - 0.5) / 0.13) ** 2)) + 0.12 * close; more ||= shut < 1.1; }
    else { if (close > 0) { close = calm ? 0 : Math.max(0, close - dt / 0.4); more = true; } S.gain = 1 + 0.12 * close; }
    const wait = mode === "rest" && on.live ? 1 : 0; still += (wait - still) * (1 - Math.exp(-dt * 5)); if (Math.abs(wait - still) > 0.004) more = true; else still = wait; // connected and quiet: one short line of light
    if (comet >= 0) { // a glint runs the way the dial wants to be turned
      comet += dt; const q = comet / 1.25; if (q >= 1 || held || locked || !calls()) comet = -1; else { const h = FROM + (TO - FROM + 40) * soft(q); S.run = [Math.max(FROM, h - 46), Math.min(TO, h)]; S.runGain = 0.5 * Math.sin(Math.PI * q); } more = true;
    }
    if (comet < 0) { S.run = still > 0 ? [FROM - 9, FROM + 9] : null; S.runGain = 0.62 * still; }
    paint();
    if (more || Math.abs(v) > 0.5 || Math.abs(to - a) > 0.04 || Math.abs(pv) > 0.02 || Math.abs(press) > 0.004 || Math.abs(tx) + Math.abs(ty) > 0.02) requestAnimationFrame(tick); else { a = to; v = pv = press = tx = ty = 0; paint(); running = false; }
  };
  const wake = () => { if (!running) { running = true; was = performance.now(); requestAnimationFrame(tick); } };
  const calls = () => mode === "ask" || mode === "wait";
  const glint = (wait) => { clearTimeout(timer); if (calm || locked || !calls()) return; timer = setTimeout(() => { if (!set.isConnected || held || locked || !calls()) return; if (!document.hidden && a < FROM + 1) { comet = 0; wake(); } glint(3400); }, wait); };
  const go = () => { if (locked) return false; locked = true; held = false; to = TO; v = Math.max(v, 170); clearTimeout(timer); wake(); return true; };
  const free = () => { locked = met = held = false; to = FROM; v = 0; set.classList.remove("met", "held"); wake(); };
  const angle = (e) => { const r = set.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, R = r.width / 3.1; return { d: (Math.atan2(y, x) * 180) / Math.PI, r: Math.hypot(x, y) / R, x: x / R, y: y / R }; };
  const lean = (n) => { if (calm) return; gx = clamp(n.x, -1, 1) * 2.6; gy = clamp(n.y, -1, 1) * 2.6; };

  grip.addEventListener("pointerdown", (e) => {
    if (locked || mode !== "ask" || !e.isPrimary || e.button) return; clearTimeout(timer); const n = angle(e); held = true; moved = 0; finger = n.d; last = a; lean(n);
    if (e.pointerType === "mouse") grip.setPointerCapture(e.pointerId); else hand.begin(); // a touch stays with the switch it landed on
    set.classList.add("held"); wake(); setTimeout(listen);
  });
  grip.addEventListener("pointermove", (e) => {
    hand.move(); if (!held) return; const n = angle(e); let d = n.d - finger; d -= Math.round(d / 360) * 360; finger = n.d; lean(n); if (n.r < 0.2) return; // over the middle an angle means nothing
    moved += Math.abs(d); a += clamp(d, -40, 40); if (a < FROM) a = FROM + (a - FROM) * 0.4; if (a >= TO - 1) { a = Math.min(a, TO); if (go()) { set.classList.remove("held"); on.shut?.(); } }
  });
  const drop = (e) => {
    hand.end(); listen(); if (!held) return; held = false; set.classList.remove("held"); const p = (a - FROM) / (TO - FROM);
    if (e.type === "pointerup" && moved < 3) { wake(); glint(60); }
    else if (e.type === "pointerup" && (p > TAKES || (p > 0.5 && v > 420)) && go()) on.shut?.();
    else { wake(); glint(2600); }
  };
  grip.addEventListener("pointerup", drop); grip.addEventListener("pointercancel", drop);
  grip.firstElementChild.addEventListener("click", (e) => e.stopPropagation()); // the switch under the finger is nobody's button
  if (!quiet) setTimeout(ready, 700);

  return {
    set,
    /** The scene has moved or come back. */
    here() { L.size(); paint(); wake(); },
    /** @param o { shut() once a finger brought it to its end, cold, live } */
    mode(next, o = {}) {
      const before = mode; on = o; mode = set.dataset.mode = next;
      if (next === "open") { if (before !== "open") { go(); if (!quiet) setTimeout(() => done(o.cold), met ? 0 : 620); } }
      else if (before !== next) { if (locked) free(); if (calls()) { if (!calm && before === "rest") pv = 9; glint(1300); } }
      wake();
    },
    /** What stands on the glass changes; the glass does not. */
    show(html) {
      if (glass.dataset.is === html) return; glass.dataset.is = html; const old = glass.lastElementChild, now = document.createElement("div"); now.innerHTML = html; glass.append(now); if (!old) return;
      now.className = "hi"; setTimeout(() => now.classList.remove("hi"), 620); // once only: moving the dial to another screen would play it again
      old.className = "bye"; setTimeout(() => old.remove(), 240);
    },
    go,
    /** Somebody tried it without the right to: it gives a little and falls back. */
    refuse() { if (locked || held || calm) return; v = 330; pv = 14; wake(); },
    /** Not confirmed: it turns back. */
    back() { free(); glint(3000); },
  };
}
