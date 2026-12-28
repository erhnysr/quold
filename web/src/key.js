// The key that has to be pushed into its slot. The pictures were drawn once, ahead of time (art/): the page only moves and fades them,
// which the graphics chip does by itself, so the key keeps up with the finger on any phone.
import home from "./key/home.webp";
import k0 from "./key/key0.webp";
import k1 from "./key/key1.webp";
import k2 from "./key/key2.webp";
import k3 from "./key/key3.webp";
import k4 from "./key/key4.webp";
import shade from "./key/shade.webp";
import slot from "./key/slot.webp";

const REST = -0.825, HOME = 0.572, TAKES = 0.82; // in thirds of the picture's width; past TAKES of the way the slot pulls the key in
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** @param on { home() once the key is in, tap() when it was only touched, broken() when the pictures did not come } */
export function keyway(on) {
  const el = document.createElement("div"), img = (c, s) => `<img class="${c}" src="${s}" alt="" draggable="false">`;
  el.className = "keyway"; el.setAttribute("aria-hidden", "true"); // the button beside it says and does the same
  el.innerHTML = `${img("slot", slot)}<i>${img("shade", shade)}</i><div class="key">${[k0, k1, k2, k3, k4].map((s) => img("", s)).join("")}</div>${img("home", home)}`;
  const key = el.querySelector(".key"), dark = el.querySelector(".shade"), faces = [...key.children];
  const calm = matchMedia("(prefers-reduced-motion:reduce)");
  let x = REST, v = 0, to = REST, lift = 0, unit = 130, held = false, inside = false, grab = 0, start = 0, last = REST, was = 0, running = false, hint = 0;

  const paint = () => {
    const far = (x - REST) / (HOME - REST), move = `translate3d(${(x * unit).toFixed(2)}px,0,0)`, pull = Math.min(Math.abs(v), 3) * 0.008;
    key.style.transform = `${move} scale(${(1 + 0.018 * lift + pull).toFixed(4)},${(1 + 0.018 * lift - pull * 0.6).toFixed(4)})`; dark.style.transform = move;
    faces.forEach((f, i) => { if (i) f.style.opacity = clamp(far * 4 - i + 1).toFixed(3); });
  };
  const tick = (now) => {
    const dt = Math.min(0.034, (now - was) / 1000 || 0.016); was = now;
    if (held) { v += ((x - last) / dt - v) * 0.3; last = x; }
    else for (let i = 0; i < 4; i++) { // a spring, in small steps so a slow frame cannot throw it off
      const h = dt / 4; v += ((to - x) * (inside ? 460 : 190) - v * (inside ? 32 : 19)) * h; x += v * h;
      if (x > HOME) { x = HOME; v *= -0.18; } if (x < REST) { x = REST; v *= -0.25; }
    }
    lift += ((held ? 1 : 0) - lift) * Math.min(1, dt * 16); paint();
    if (held || Math.abs(v) > 0.004 || Math.abs(to - x) > 0.0008 || lift > 0.004) requestAnimationFrame(tick); else { x = to; v = lift = 0; paint(); running = false; }
  };
  const wake = () => { if (!running) { running = true; was = performance.now(); requestAnimationFrame(tick); } };
  const nudge = (push) => { if (!held && !inside && !calm.matches) { v = push; wake(); } };
  const go = () => { if (inside) return false; inside = true; held = false; to = HOME; v = Math.max(v, 1.5); el.classList.add("lit"); navigator.vibrate?.([12, 30, 8]); wake(); return true; };

  key.addEventListener("pointerdown", (e) => { if (inside || !e.isPrimary || e.button) return; clearTimeout(hint); held = true; start = e.clientX; grab = e.clientX - x * unit; last = x; key.setPointerCapture(e.pointerId); wake(); });
  key.addEventListener("pointermove", (e) => { if (!held) return; x = clamp((e.clientX - grab) / unit, REST, HOME); if (x > HOME - 0.03 && go()) on.home(); });
  const drop = (e) => {
    if (!held) return; held = false;
    if (e.type === "pointerup" && Math.abs(e.clientX - start) < 6) { on.tap(); nudge(2.6); }
    else if (e.type === "pointerup" && (x - REST) / (HOME - REST) > TAKES && go()) on.home();
  };
  key.addEventListener("pointerup", drop); key.addEventListener("pointercancel", drop);
  el.addEventListener("error", () => on.broken(), true);
  new ResizeObserver(() => { unit = el.clientWidth / 3; paint(); }).observe(el);

  return {
    el,
    /** Back in its resting place, for a new question. */
    place() { inside = held = false; x = to = REST; v = lift = 0; el.classList.remove("lit"); paint(); clearTimeout(hint); hint = setTimeout(() => nudge(2.4), 900); },
    /** The button was pressed instead: the key follows. */
    go,
    /** Not confirmed: the slot lets go of it. */
    back() { inside = held = false; to = REST; el.classList.remove("lit"); wake(); },
  };
}
