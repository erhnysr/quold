import { parseEther } from "viem";
import { brand } from "./brand.js";
import { demoChain } from "./chain.js";
import { getLang, net, newPair, t } from "./core.js";
import { langSwitch } from "./lang.js";
import { mountPhone } from "./phone.js";
import { pageRelay } from "./relay.js";
import { mountVault } from "./vault.js";

const $ = (i) => document.getElementById(i), calm = matchMedia("(prefers-reduced-motion:reduce)");
const ease = (x) => x * x * (3 - 2 * x), clamp = (x) => Math.max(0, Math.min(1, x));

// ---- words
const texts = [...document.querySelectorAll("[data-tr]")].map((e) => [e, e.textContent, e.dataset.tr]);
let joined = false, broken = false;
const say = () => {
  for (const [e, en, tr] of texts) e.textContent = t(en, tr);
  $("w1").textContent = joined ? t("Two", "İki") : t("One", "Tek"); $("w2").textContent = joined ? t("will do", "yeter") : t("won’t do", "yetmez");
  if (joined && getLang() === "en") texts.find(([e]) => e.dataset.tr === "anahtar")[0].textContent = "keys";
  $("lock").querySelector(".lit").replaceChildren(...["header", "p", "h1"].map((q) => { const c = $("lock").querySelector(".l>" + q).cloneNode(true); if (q === "h1") { const d = document.createElement("div"); d.className = "big"; d.append(...c.childNodes); d.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id")); return d; } if (q === "header") c.innerHTML = brand(); return c; }));
  $("join").textContent = joined ? t("Take it away", "Telefonu çıkar") : t("Add the phone", "Telefonu ekle");
  $("qh").textContent = broken ? t("Wallet broken, vault shut", "Cüzdan kırıldı, kasa kapalı") : t("A second key made for quantum", "Kuantuma karşı ikinci anahtar");
  $("qp").textContent = broken ? t("The phone half holds. Without its signature, nothing above the daily limit leaves.", "Telefon yarısı yerinde. O imza olmadan günlük sınırın üstünde para çıkmaz.")
    : t("Half of the lock is your wallet. The other half is an ML-DSA key on your phone, the NIST standard for signatures that quantum computers are not expected to break.", "Kilidin bir yarısı cüzdanın. Öbür yarısı telefonundaki ML-DSA anahtarı: kuantum bilgisayarların kırması beklenmeyen, NIST standardı bir imza.");
  $("break").textContent = broken ? t("Start over", "Başa dön") : t("Break the wallet", "Cüzdanı kır");
};
langSwitch($("lang")); addEventListener("lang", say); if (net.vault) { $("go").hidden = false; $("contract").href = `${net.explorer}/address/${net.vault}`; }

// ---- the first screen is the lock: scrolling joins it, then light spreads from the tooth; scrolling back undoes both
{
  const box = $("lock"), l = box.querySelector(".l"), r = box.querySelector(".r"), lit = box.querySelector(".lit");
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight, tall = W <= 820, at = clamp(-$("open").getBoundingClientRect().top / ($("open").offsetHeight - H)), p = clamp(at / 0.45), day = ease(clamp((at - 0.43) / 0.4)), k = 1 - ease(p);
    const g = k * (tall ? 44 : Math.min(96, W * 0.075)) + 3;
    if (tall) { const y = H / 2, T = W * 0.24, D = 46, x = W * 0.62;
      l.style.clipPath = `path('M0 0H${W}V${y - g / 2}H${x + T}V${y - g / 2 + D}H${x}V${y - g / 2}H0Z')`;
      r.style.clipPath = `path('M0 ${y + g / 2}H${x - 3}V${y + g / 2 + D}H${x + T + 3}V${y + g / 2}H${W}V${H}H0Z')`;
    } else { const x = W / 2, T = H * 0.2, D = Math.min(110, W * 0.075), y = H * 0.3;
      l.style.clipPath = `path('M0 0H${x - g / 2}V${y}H${x - g / 2 + D}V${y + T}H${x - g / 2}V${H}H0Z')`;
      r.style.clipPath = `path('M${x + g / 2} 0H${W}V${H}H${x + g / 2}V${y + T + 3}H${x + g / 2 + D}V${y - 3}H${x + g / 2}Z')`; }
    lit.style.clipPath = `circle(${day * Math.hypot(W, H)}px at ${tall ? W * 0.74 : W / 2 + 40}px ${tall ? H / 2 : H * 0.4}px)`; box.classList.toggle("day", day > 0.42);
    if (joined !== p > 0.92) { joined = p > 0.92; say(); }
  };
  $("join").onclick = () => scrollTo({ top: joined ? 0 : $("open").offsetTop + ($("open").offsetHeight - box.clientHeight) * 0.9, behavior: calm.matches ? "auto" : "smooth" });
  addEventListener("scroll", draw, { passive: true }); const ro = new ResizeObserver(draw); ro.observe(box); draw();
}

// ---- a lock in square dots; the wallet half breaks, the phone half stays
{
  const box = $("quantum"), cv = box.querySelector("canvas"), x = cv.getContext("2d");
  let dots = [], W, H, cell, v = 0, to = 0, was, on = false;
  const paint = () => {
    x.clearRect(0, 0, W, H);
    for (const [a, b, s, left, dx, dy, wait] of dots) { const e = left ? ease(clamp((v - wait) / 0.65)) : 0, z = (left === null ? 0.2 : 0.3 + 0.62 * s) * cell * (1 - 0.62 * e);
      x.globalAlpha = left === null ? 0.5 : (0.35 + 0.65 * s) * (1 - 0.72 * e); x.fillStyle = left === null ? "#312566" : left ? "#fff" : "#957dff"; x.fillRect(a + (cell - z) / 2 + (dx || 0) * e, b + (cell - z) / 2 + (dy || 0) * e, z, z); }
    x.globalAlpha = 1;
  };
  const build = () => {
    W = box.clientWidth; H = box.clientHeight; const d = Math.min(devicePixelRatio, 2), tall = W <= 820; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); cell = tall ? 7 : Math.max(8, Math.round(W / 140));
    const k = document.createElement("canvas"), nx = Math.ceil(W / cell), ny = Math.ceil(H / cell); k.width = nx; k.height = ny; const q = k.getContext("2d", { willReadFrequently: true });
    const S = tall ? Math.min(W * 0.76, H * 0.36) : Math.min(W * 0.4, H * 0.62), cx = (tall ? W * 0.5 : W * 0.74) / cell, top = (tall ? H - S * 1.3 - 12 : H * 0.5 - S * 0.62) / cell, s = S / cell;
    const sg = q.createLinearGradient(cx - s * 0.3, 0, cx + s * 0.3, 0); [[0, 0.55], [0.12, 1], [0.3, 0.5], [0.7, 0.5], [0.86, 1], [1, 0.4]].forEach(([p, g]) => sg.addColorStop(p, `rgb(${g * 255},${g * 255},${g * 255})`));
    q.strokeStyle = sg; q.lineWidth = s * 0.13; q.beginPath(); q.moveTo(cx - s * 0.27, top + s * 0.55); q.lineTo(cx - s * 0.27, top + s * 0.33); q.arc(cx, top + s * 0.33, s * 0.27, Math.PI, 0); q.lineTo(cx + s * 0.27, top + s * 0.55); q.stroke();
    const bg = q.createLinearGradient(cx - s * 0.5, top + s * 0.45, cx + s * 0.45, top + s * 1.25); bg.addColorStop(0, "#fff"); bg.addColorStop(0.45, "#b0b0b0"); bg.addColorStop(1, "#505050"); q.fillStyle = bg; q.fillRect(cx - s * 0.5, top + s * 0.48, s, s * 0.78); q.fillStyle = "#fff"; q.fillRect(cx - s * 0.5, top + s * 0.48, s, s * 0.035);
    q.fillStyle = "#000"; const w = Math.max(1.4, s * 0.026); q.fillRect(cx - w / 2, top, w, s * 0.72); q.fillRect(cx - w / 2, top + s * 0.72 - w / 2, s * 0.17, w); q.fillRect(cx + s * 0.17 - w, top + s * 0.72 - w / 2, w, s * 0.3); q.fillRect(cx - w / 2, top + s * 1.02 - w, s * 0.17, w); q.fillRect(cx - w / 2, top + s * 1.02 - w, w, s * 0.3);
    const p = q.getImageData(0, 0, nx, ny).data; dots = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const g = p[(j * nx + i) * 4] / 255, tooth = i < cx + s * 0.17 - w / 2 && j > top + s * 0.72 && j < top + s * 1.02, a = Math.random() * 6.283, f = Math.random();
      if (g > 0.09) dots.push([i * cell, j * cell, g, i < cx || tooth, Math.cos(a) * (60 + f * W * 0.5) - W * 0.12, Math.sin(a) * (60 + f * H * 0.5), Math.random() * 0.35]); else if ((i * 7 + j * 13) % 5 === 0) dots.push([i * cell, j * cell, 0.12, null]); }
    paint();
  };
  const step = (n) => { v += Math.sign(to - v) * Math.min(Math.abs(to - v), Math.min(50, n - was) / 1300); was = n; paint(); if (v !== to) requestAnimationFrame(step); else on = false; };
  $("break").onclick = () => { broken = !broken; to = +broken; say(); if (calm.matches) { v = to; paint(); } else if (!on) { on = true; was = performance.now(); requestAnimationFrame(step); } };
  const ro = new ResizeObserver(build); ro.observe(box);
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
