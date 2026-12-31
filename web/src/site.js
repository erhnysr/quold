import { parseEther } from "viem";
import { demoChain } from "./chain.js";
import { net, newPair, t } from "./core.js";
import { dial } from "./dial.js";
import face from "./dial/face.webp";
import gloss from "./dial/gloss.webp";
import side from "./dial/side.webp";
import { langSwitch, pageWords } from "./lang.js";
import { openVault } from "./open-vault.js";
import { mountPhone } from "./phone.js";
import { pageRelay } from "./relay.js";
import { number } from "./signs.js";
import { mountVault } from "./vault.js";

const $ = (i) => document.getElementById(i), calm = matchMedia("(prefers-reduced-motion:reduce)");
const ease = (x) => x * x * (3 - 2 * x), clamp = (x) => Math.max(0, Math.min(1, x));

// ---- words
pageWords();
let joined = false, broken = false, hero;
/** The words change where they stand. */
const change = (el, html, move) => { const old = el.lastElementChild; if (old.innerHTML === html) return; const now = document.createElement("span"); now.innerHTML = html; if (move && !calm.matches) { now.className = "hi"; old.className = "bye"; setTimeout(() => old.remove(), 240); el.append(now); } else el.replaceChildren(now); };
const say = (move) => {
  change($("w"), joined ? t("Two<br>keys<br>will do", "İki<br>anahtar<br>yeter") : t("One<br>key<br>won’t do", "Tek<br>anahtar<br>yetmez"), move === true);
  $("join").textContent = joined ? t("Take the phone away", "Telefonu çıkar") : t("Add the phone", "Telefonu ekle");
  hero?.show(joined ? number("2", t("keys", "anahtar")) : number("1", t("key", "anahtar")));
  $("qh").textContent = broken ? t("Wallet broken, vault shut", "Cüzdan kırıldı, kasa kapalı") : t("A second key made for quantum", "Kuantuma karşı ikinci anahtar");
  $("qp").textContent = broken ? t("The phone half holds. Without its signature, nothing above the daily limit leaves.", "Telefon yarısı yerinde. O imza olmadan günlük sınırın üstünde para çıkmaz.")
    : t("Half of the lock is your wallet. The other half is an ML-DSA key on your phone, the NIST standard for signatures that quantum computers are not expected to break.", "Kilidin bir yarısı cüzdanın. Öbür yarısı telefonundaki ML-DSA anahtarı: kuantum bilgisayarların kırması beklenmeyen, NIST standardı bir imza.");
  $("break").textContent = broken ? t("Start over", "Başa dön") : t("Break the wallet", "Cüzdanı kır");
};
langSwitch($("lang")); addEventListener("lang", () => say()); if (net.vault) { $("go").hidden = false; document.querySelectorAll(".contract").forEach((a) => { a.href = `${net.explorer}/address/${net.vault}`; }); } else document.querySelector("footer .contract").remove();
$("key").innerHTML = openVault.key.slice(2).match(/.{32}/g).map((r) => `<span>${r.match(/.{16}/g).map((q) => `<span>${q}</span>`).join("")}</span>`).join("");

// ---- the first screen is the vault: with one key it stays shut; add the phone and the dial goes round and lights the room.
// It runs on time, not on scroll, so it never waits for a finger: once by itself, on the first scroll if that comes sooner, and on the button.
// With a mouse the dial itself can be turned; on a phone the finger is left to scroll the page.
{
  const box = $("lock"), stage = box.querySelector(".stage"), mouse = matchMedia("(pointer:fine)").matches; let timer, played = false;
  hero = dial(box.querySelector(".sun"), { quiet: !mouse }); stage.append(hero.set); hero.here();
  const set = (on) => {
    played = true; box.classList.toggle("day", on); hero.mode(on ? "open" : mouse ? "ask" : "wait", { shut: () => set(true) });
    clearTimeout(timer); timer = setTimeout(() => { joined = on; say(true); }, calm.matches ? 0 : on ? 420 : 160);
  };
  const once = () => { if (!played && !calm.matches && !box.querySelector(".held")) set(true); };
  hero.mode(mouse ? "ask" : "wait", { shut: () => set(true) });
  $("join").onclick = () => set(!box.classList.contains("day")); if (!mouse) stage.onclick = $("join").onclick;
  document.fonts.ready.then(() => setTimeout(once, 2600)); addEventListener("scroll", once, { passive: true, once: true });
}

// ---- the same dial in square dots; the wallet half breaks, the phone half stays
{
  const box = $("quantum"), cv = box.querySelector("canvas"), x = cv.getContext("2d"), pics = [side, face, gloss].map((s) => { const i = new Image(); i.src = s; return i; });
  let dots = [], W, H, cell, v = 0, to = 0, was, on = false;
  const paint = () => {
    x.clearRect(0, 0, W, H);
    for (const [a, b, s, left, dx, dy, wait, lit] of dots) { const e = left ? ease(clamp((v - wait) / 0.65)) : 0, z = (left === null ? 0.2 : 0.26 + 0.64 * s) * cell * (1 - 0.62 * e);
      x.globalAlpha = left === null ? 0.5 : (0.3 + 0.7 * s) * (1 - 0.72 * e); x.fillStyle = left === null ? "#312566" : left ? "#fff" : lit ? "#e4dcff" : "#957dff"; x.fillRect(a + (cell - z) / 2 + (dx || 0) * e, b + (cell - z) / 2 + (dy || 0) * e, z, z); }
    x.globalAlpha = 1;
  };
  const build = () => {
    W = box.clientWidth; H = box.clientHeight; const d = Math.min(devicePixelRatio, 2), tall = W <= 820; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); cell = tall ? 6 : Math.max(8, Math.round(W / 170));
    const k = document.createElement("canvas"), nx = Math.ceil(W / cell), ny = Math.ceil(H / cell); k.width = nx; k.height = ny; const q = k.getContext("2d", { willReadFrequently: true });
    const u = (tall ? Math.min(W * 0.4, H * 0.215) : Math.min(W * 0.2, H * 0.38)) / cell, cx = Math.round((tall ? W * 0.5 : W * 0.72) / cell) + 0.5, cy = Math.round((tall ? H - u * cell * 1.2 - 24 : H * 0.5) / cell) + 0.5;
    q.translate(cx, cy); q.scale(u, u); q.imageSmoothingQuality = "high"; for (const i of pics) q.drawImage(i, -1.55, -1.55, 3.1, 3.1);
    q.fillStyle = "#fff"; const m = 0.6 / 30; q.save(); q.translate(-0.3, -0.3); q.scale(m, m); q.fill(new Path2D("M0 0h24v17h-6V6H6v12h11v6H0zM21 21h9v9h-9z")); q.restore();
    q.strokeStyle = "#fff"; q.lineWidth = Math.max(0.05, 1.3 / u); q.beginPath(); q.arc(0, 0, 1.1, 0, 7); q.stroke();
    const p = q.getImageData(0, 0, nx, ny).data; dots = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const n = (j * nx + i) * 4, l = ((p[n] * 0.3 + p[n + 1] * 0.5 + p[n + 2] * 0.2) / 255) * (p[n + 3] / 255), g = Math.min(1, l ** 1.35 * 1.2), a = Math.random() * 6.283, f = Math.random(), mx = i + 0.5 - cx, my = j + 0.5 - cy, core = Math.hypot(mx, my) < u * 0.52, gap = !core && i + 0.5 === cx, wallet = core ? !(mx / u > 0.1 && my / u > 0.1) : mx < 0; // on the glass stands the mark: its frame is the wallet, its loose corner the phone
      if (g > 0.07 && !gap) dots.push([i * cell, j * cell, g, wallet, Math.cos(a) * (60 + f * W * 0.5) - W * 0.12, Math.sin(a) * (60 + f * H * 0.5), Math.random() * 0.35, Math.hypot(mx, my) > u * 1.03]); else if ((i * 7 + j * 13) % 5 === 0) dots.push([i * cell, j * cell, 0.12, null]); }
    paint();
  };
  const step = (n) => { v += Math.sign(to - v) * Math.min(Math.abs(to - v), Math.min(50, n - was) / 1300); was = n; paint(); if (v !== to) requestAnimationFrame(step); else on = false; };
  $("break").onclick = () => { broken = !broken; to = +broken; say(); if (calm.matches) { v = to; paint(); } else if (!on) { on = true; was = performance.now(); requestAnimationFrame(step); } };
  Promise.all(pics.map((i) => i.decode())).catch(() => {}).then(() => new ResizeObserver(build).observe(box));
}
say();

// ---- the demo: the same vault and phone code as the product, on rules that run in this page
{
  const owner = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed", friend = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", pair = newPair(), chain = demoChain(owner), wire = pageRelay();
  const V = $("demo-vault"), P = $("demo-phone");
  // On a small screen the two devices sit under each other, so the page moves to the one whose turn it is.
  const look = (el) => innerWidth <= 820 && el.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  const phone = mountPhone(P, { where: chain.where, demo: true, pairing: () => pair, connect: (p, on) => wire(p, "phone", (m) => { on(m); if (m.k === "ask") look(P); }) });
  chain.begin(phone.pk, parseEther("10"), parseEther("240"));
  const vault = mountVault(V, { chain, demo: pair, connect: (p, on) => wire(p, "computer", (m) => { on(m); if (m.k === "yes" || m.k === "no") setTimeout(() => look(V.querySelector(".vault .r")), 1100); }), pairUrl: () => "" });
  vault.connect().then(() => vault.fill("send", { to: friend, amount: "50" }));
}
